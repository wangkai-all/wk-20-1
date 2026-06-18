import type {
  WorkflowDefinition,
  TriggerPayload,
  TriggerHandle,
} from "../types";
import { TriggerRegistry } from "../trigger/registry";
import { WorkflowExecutor } from "../engine/executor";

export class Scheduler {
  private triggerRegistry: TriggerRegistry;
  private executor: WorkflowExecutor;
  private activeTriggers: Map<string, TriggerHandle[]> = new Map();

  constructor(triggerRegistry: TriggerRegistry, executor: WorkflowExecutor) {
    this.triggerRegistry = triggerRegistry;
    this.executor = executor;
  }

  startWorkflow(workflow: WorkflowDefinition): void {
    const handles: TriggerHandle[] = [];

    for (const triggerDef of workflow.triggers) {
      const trigger = this.triggerRegistry.get(triggerDef.type);
      if (!trigger) continue;

      const handle = trigger.start(triggerDef.config, (payload: TriggerPayload) => {
        this.executor.execute(workflow, payload);
      });

      handles.push(handle);
    }

    this.activeTriggers.set(workflow.id, handles);
  }

  stopWorkflow(workflowId: string): void {
    const handles = this.activeTriggers.get(workflowId);
    if (!handles) return;

    for (const handle of handles) {
      handle.stop();
    }

    this.activeTriggers.delete(workflowId);
  }

  startAll(workflows: WorkflowDefinition[]): void {
    for (const workflow of workflows) {
      if (workflow.enabled) {
        this.startWorkflow(workflow);
      }
    }
  }

  stopAll(): void {
    for (const [workflowId, handles] of this.activeTriggers) {
      for (const handle of handles) {
        handle.stop();
      }
    }
    this.activeTriggers.clear();
  }

  isRunning(workflowId: string): boolean {
    return this.activeTriggers.has(workflowId);
  }
}
