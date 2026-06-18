#!/usr/bin/env node

import os from 'os';
import path from 'path';
import fs from 'fs';
import { Command } from 'commander';
import { YamlLoader } from '../config';
import { WorkflowManager } from '../management/workflow-manager';
import { HistoryStore, WorkflowExecutor } from '../engine';
import { CredentialStore, CredentialResolverImpl } from '../credential';
import { createDefaultNodeRegistry } from '../node';
import { createDefaultTriggerRegistry } from '../trigger';
import { Scheduler } from '../scheduler';
import { RateLimiter } from '../management/rate-limiter';
import { WorkflowLogger } from '../observability';
import type { WorkflowDefinition, TriggerPayload } from '../types';

interface EngineContext {
  workflowManager: WorkflowManager;
  historyStore: HistoryStore;
  credentialStore: CredentialStore;
  nodeRegistry: ReturnType<typeof createDefaultNodeRegistry>;
  triggerRegistry: ReturnType<typeof createDefaultTriggerRegistry>;
  scheduler: Scheduler;
  executor: WorkflowExecutor;
  rateLimiter: RateLimiter;
  yamlLoader: YamlLoader;
}

function initContext(): EngineContext {
  const homeDir = os.homedir();
  const baseDir = path.join(homeDir, '.workflow-engine');
  fs.mkdirSync(baseDir, { recursive: true });

  const dbPath = path.join(baseDir, 'db.sqlite');
  const credentialsPath = path.join(baseDir, 'credentials.sqlite');

  const yamlLoader = new YamlLoader();
  const workflowManager = new WorkflowManager(dbPath);
  const historyStore = new HistoryStore(dbPath);
  const credentialStore = new CredentialStore(credentialsPath);
  const nodeRegistry = createDefaultNodeRegistry();
  const triggerRegistry = createDefaultTriggerRegistry();

  const credentialResolver = new CredentialResolverImpl(credentialStore, {});
  const executor = new WorkflowExecutor(nodeRegistry, historyStore, credentialResolver);
  const scheduler = new Scheduler(triggerRegistry, executor);
  const rateLimiter = new RateLimiter({ maxConcurrent: 5, maxPerMinute: 60 });

  return {
    workflowManager,
    historyStore,
    credentialStore,
    nodeRegistry,
    triggerRegistry,
    scheduler,
    executor,
    rateLimiter,
    yamlLoader,
  };
}

const program = new Command();

program
  .name('wf')
  .description('Local Workflow Automation Engine CLI')
  .version('1.0.0');

program
  .command('add <file>')
  .description('Add a workflow from a YAML file')
  .option('-e, --enable', 'Enable the workflow immediately')
  .action((file: string, options: { enable?: boolean }) => {
    const ctx = initContext();
    try {
      const definition = ctx.yamlLoader.loadFile(path.resolve(file));
      if (options.enable) {
        definition.enabled = true;
      }
      ctx.workflowManager.add(definition);
      console.log(`Workflow added: ${definition.id} (v${definition.version})`);
      if (options.enable) {
        ctx.scheduler.startWorkflow(definition);
        console.log(`Workflow enabled and triggers started: ${definition.id}`);
      }
    } catch (err) {
      console.error(`Failed to add workflow: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('run <workflowId>')
  .description('Manually trigger a workflow execution')
  .option('-p, --payload <json>', 'Pass payload data as JSON')
  .action(async (workflowId: string, options: { payload?: string }) => {
    const ctx = initContext();
    try {
      const workflow = ctx.workflowManager.get(workflowId);
      if (!workflow) {
        console.error(`Workflow not found: ${workflowId}`);
        process.exit(1);
      }
      let payloadData: Record<string, unknown> = {};
      if (options.payload) {
        payloadData = JSON.parse(options.payload);
      }
      const payload: TriggerPayload = {
        triggerId: 'manual',
        triggerType: 'manual',
        data: payloadData,
        timestamp: Date.now(),
      };
      const record = await ctx.executor.execute(workflow, payload);
      console.log(`Execution completed: ${record.id}`);
      console.log(`Status: ${record.status}`);
      if (record.error) {
        console.error(`Error: ${record.error}`);
      }
    } catch (err) {
      console.error(`Failed to run workflow: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('list')
  .description('List all workflows')
  .option('-a, --all', 'Show disabled workflows too')
  .action((options: { all?: boolean }) => {
    const ctx = initContext();
    try {
      const workflows = ctx.workflowManager.list(!options.all);
      if (workflows.length === 0) {
        console.log('No workflows found.');
        return;
      }
      const rows = workflows.map((w) => ({
        id: w.id,
        name: w.name,
        version: w.version,
        enabled: w.enabled,
      }));
      console.table(rows);
    } catch (err) {
      console.error(`Failed to list workflows: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('logs [workflowId]')
  .description('Show execution logs')
  .option('-n, --limit <number>', 'Number of records to show', '20')
  .option('-e, --execution <executionId>', 'Show specific execution details')
  .action((workflowId: string | undefined, options: { limit: string; execution?: string }) => {
    const ctx = initContext();
    try {
      const limit = parseInt(options.limit, 10);

      if (options.execution) {
        const record = ctx.historyStore.getExecution(options.execution);
        if (!record) {
          console.error(`Execution not found: ${options.execution}`);
          process.exit(1);
        }
        console.log(`Execution: ${record.id}`);
        console.log(`Workflow: ${record.workflowId} (v${record.workflowVersion})`);
        console.log(`Status: ${record.status}`);
        console.log(`Started: ${new Date(record.startedAt).toISOString()}`);
        if (record.finishedAt) {
          console.log(`Finished: ${new Date(record.finishedAt).toISOString()}`);
        }
        if (record.error) {
          console.error(`Error: ${record.error}`);
        }
        if (record.nodeExecutions.length > 0) {
          const nodeRows = record.nodeExecutions.map((ne) => ({
            nodeId: ne.nodeId,
            nodeType: ne.nodeType,
            status: ne.status,
            error: ne.error ?? '',
            startedAt: ne.startedAt ? new Date(ne.startedAt).toISOString() : '',
            finishedAt: ne.finishedAt ? new Date(ne.finishedAt).toISOString() : '',
            retryCount: ne.retryCount,
          }));
          console.table(nodeRows);
        }
        return;
      }

      const records = ctx.historyStore.listExecutions(workflowId, limit);
      if (records.length === 0) {
        console.log('No execution logs found.');
        return;
      }
      const rows = records.map((r) => ({
        id: r.id,
        workflowId: r.workflowId,
        status: r.status,
        startedAt: new Date(r.startedAt).toISOString(),
        finishedAt: r.finishedAt ? new Date(r.finishedAt).toISOString() : '',
        error: r.error ?? '',
      }));
      console.table(rows);
    } catch (err) {
      console.error(`Failed to read logs: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('enable <workflowId>')
  .description('Enable a workflow and start its triggers')
  .action((workflowId: string) => {
    const ctx = initContext();
    try {
      const workflow = ctx.workflowManager.get(workflowId);
      if (!workflow) {
        console.error(`Workflow not found: ${workflowId}`);
        process.exit(1);
      }
      ctx.workflowManager.enable(workflowId);
      workflow.enabled = true;
      ctx.scheduler.startWorkflow(workflow);
      console.log(`Workflow enabled: ${workflowId}`);
    } catch (err) {
      console.error(`Failed to enable workflow: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('disable <workflowId>')
  .description('Disable a workflow and stop its triggers')
  .action((workflowId: string) => {
    const ctx = initContext();
    try {
      const workflow = ctx.workflowManager.get(workflowId);
      if (!workflow) {
        console.error(`Workflow not found: ${workflowId}`);
        process.exit(1);
      }
      ctx.workflowManager.disable(workflowId);
      ctx.scheduler.stopWorkflow(workflowId);
      console.log(`Workflow disabled: ${workflowId}`);
    } catch (err) {
      console.error(`Failed to disable workflow: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('remove <workflowId>')
  .description('Remove a workflow')
  .action((workflowId: string) => {
    const ctx = initContext();
    try {
      ctx.scheduler.stopWorkflow(workflowId);
      ctx.workflowManager.remove(workflowId);
      console.log(`Workflow removed: ${workflowId}`);
    } catch (err) {
      console.error(`Failed to remove workflow: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program
  .command('rerun <executionId>')
  .description('Re-run a previous execution')
  .action(async (executionId: string) => {
    const ctx = initContext();
    try {
      const previous = ctx.historyStore.getExecution(executionId);
      if (!previous) {
        console.error(`Execution not found: ${executionId}`);
        process.exit(1);
      }
      const workflow = ctx.workflowManager.get(previous.workflowId);
      if (!workflow) {
        console.error(`Workflow not found: ${previous.workflowId}`);
        process.exit(1);
      }
      const record = await ctx.executor.rerun(executionId, workflow);
      console.log(`Re-execution completed: ${record.id}`);
      console.log(`Status: ${record.status}`);
      if (record.error) {
        console.error(`Error: ${record.error}`);
      }
    } catch (err) {
      console.error(`Failed to rerun execution: ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  });

program.parse();
