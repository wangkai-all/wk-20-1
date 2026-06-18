import { v4 as uuidv4 } from "uuid";
import type {
  NodeId,
  WorkflowDefinition,
  EdgeDefinition,
  NodeDefinition,
  ExecutionRecord,
  NodeExecutionRecord,
  TriggerPayload,
  NodeInput,
  NodeOutput,
  ExecutionContext,
  VariableScope,
  ExecutionLogger,
  NodeContract,
  CredentialResolver,
} from "../types";
import { VariableScopeImpl } from "../variable/scope";
import { NodeRegistry } from "../node/registry";
import { HistoryStore } from "./history";
import { RetryExecutor } from "./retry";
import {
  topologicalSort,
  buildAdjacencyList,
  buildReverseAdjacencyList,
  getConditionEdges,
} from "./dag";

class ConsoleLogger implements ExecutionLogger {
  info(message: string, data?: Record<string, unknown>): void {
    console.log(`[INFO] ${message}`, data ?? "");
  }
  warn(message: string, data?: Record<string, unknown>): void {
    console.warn(`[WARN] ${message}`, data ?? "");
  }
  error(message: string, data?: Record<string, unknown>): void {
    console.error(`[ERROR] ${message}`, data ?? "");
  }
}

class NoOpCredentialResolver implements CredentialResolver {
  get(_key: string): string {
    throw new Error(`Credential not found: ${_key}`);
  }
  has(_key: string): boolean {
    return false;
  }
}

function findDownstreamNodes(
  startNodeId: NodeId,
  edges: EdgeDefinition[],
  allNodeIds: Set<NodeId>
): Set<NodeId> {
  const adj = buildAdjacencyList(edges);
  const visited = new Set<NodeId>();
  const queue: NodeId[] = [startNodeId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const neighbors = adj.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (!allNodeIds.has(neighbor)) continue;
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      queue.push(neighbor);
    }
  }

  return visited;
}

export class WorkflowExecutor {
  private nodeRegistry: NodeRegistry;
  private historyStore: HistoryStore;
  private retryExecutor: RetryExecutor;
  private credentialResolver: CredentialResolver;

  constructor(
    nodeRegistry: NodeRegistry,
    historyStore: HistoryStore,
    credentialResolver?: CredentialResolver
  ) {
    this.nodeRegistry = nodeRegistry;
    this.historyStore = historyStore;
    this.retryExecutor = new RetryExecutor();
    this.credentialResolver = credentialResolver ?? new NoOpCredentialResolver();
  }

  async execute(
    workflow: WorkflowDefinition,
    payload: TriggerPayload
  ): Promise<ExecutionRecord> {
    const executionId = uuidv4();
    const now = Date.now();

    const record: ExecutionRecord = {
      id: executionId,
      workflowId: workflow.id,
      workflowVersion: workflow.version,
      status: "running",
      triggerPayload: payload,
      startedAt: now,
      nodeExecutions: [],
    };

    this.historyStore.saveExecution(record);

    const variables = new VariableScopeImpl();
    variables.set("trigger", payload.data);

    const logger = new ConsoleLogger();

    const nodeMap = new Map<NodeId, NodeDefinition>();
    for (const node of workflow.nodes) {
      nodeMap.set(node.id, node);
    }

    let sorted: NodeId[];
    try {
      sorted = topologicalSort(workflow.nodes, workflow.edges);
    } catch (err) {
      record.status = "failed";
      record.error = err instanceof Error ? err.message : String(err);
      record.finishedAt = Date.now();
      this.historyStore.saveExecution(record);
      return record;
    }

    const allNodeIds = new Set(workflow.nodes.map((n) => n.id));
    const skippedNodes = new Set<NodeId>();
    const processedNodes = new Set<NodeId>();

    try {
      for (const nodeId of sorted) {
        if (processedNodes.has(nodeId)) continue;

        if (skippedNodes.has(nodeId)) {
          const nodeDef = nodeMap.get(nodeId)!;
          record.nodeExecutions.push({
            nodeId,
            nodeType: nodeDef.type,
            status: "skipped",
            input: {},
            retryCount: 0,
          });
          this.historyStore.saveExecution(record);
          continue;
        }

        const nodeDef = nodeMap.get(nodeId)!;
        const contract = this.nodeRegistry.get(nodeDef.type);

        if (!contract) {
          const ne: NodeExecutionRecord = {
            nodeId,
            nodeType: nodeDef.type,
            status: "failed",
            input: {},
            error: `Unknown node type: ${nodeDef.type}`,
            startedAt: Date.now(),
            finishedAt: Date.now(),
            retryCount: 0,
          };
          record.nodeExecutions.push(ne);
          this.historyStore.saveExecution(record);

          if (nodeDef.onFailure === "abort" || !nodeDef.onFailure) {
            record.status = "failed";
            record.error = `Unknown node type: ${nodeDef.type}`;
            record.finishedAt = Date.now();
            this.historyStore.saveExecution(record);
            return record;
          }
          continue;
        }

        const upstreamData = this.buildNodeInput(
          nodeId,
          workflow.edges,
          variables
        );
        const nodeInput: NodeInput = { data: upstreamData };

        const context: ExecutionContext = {
          workflowId: workflow.id,
          executionId,
          variables: variables.child(""),
          credentials: this.credentialResolver,
          logger,
          nodeId,
        };

        const startedAt = Date.now();
        let output: NodeOutput;
        let retryCount = 0;

        try {
          if (nodeDef.retry) {
            output = await this.retryExecutor.executeWithRetry(
              () => contract.execute(nodeInput, context),
              nodeDef.retry,
              logger
            );
            retryCount = this.retryExecutor.lastAttemptCount - 1;
          } else {
            output = await contract.execute(nodeInput, context);
          }
        } catch (err) {
          const errorMessage = err instanceof Error ? err.message : String(err);
          output = { success: false, data: {}, error: errorMessage };
          retryCount = this.retryExecutor.lastAttemptCount;
        }

        const finishedAt = Date.now();

        variables.set(`nodes.${nodeId}`, output);
        variables.set(`nodes.${nodeId}.data`, output.data);

        const ne: NodeExecutionRecord = {
          nodeId,
          nodeType: nodeDef.type,
          status: output.success ? "success" : "failed",
          input: upstreamData,
          output: output.data,
          error: output.error,
          startedAt,
          finishedAt,
          retryCount,
        };
        record.nodeExecutions.push(ne);

        if (!output.success) {
          const onFailure = nodeDef.onFailure ?? "abort";
          if (onFailure === "abort") {
            record.status = "failed";
            record.error = output.error;
            record.finishedAt = Date.now();
            this.historyStore.saveExecution(record);
            return record;
          } else if (onFailure === "skip") {
            ne.status = "skipped";
          }
        }

        if (nodeDef.type === "if" && output.success) {
          const conditionResult = output.data.conditionResult as boolean;
          const { trueEdges, falseEdges } = getConditionEdges(
            workflow.edges,
            nodeId
          );
          const edgesToSkip = conditionResult ? falseEdges : trueEdges;
          for (const edge of edgesToSkip) {
            const downstream = findDownstreamNodes(
              edge.to,
              workflow.edges,
              allNodeIds
            );
            for (const dnId of downstream) {
              skippedNodes.add(dnId);
            }
          }
        }

        if (nodeDef.type === "loop" && output.success) {
          const items = output.data.items as unknown[];
          const itemVar = (output.data.itemVar as string) ?? "item";
          const indexVar = (output.data.indexVar as string) ?? "index";

          const downstreamNodeIds = findDownstreamNodes(
            nodeId,
            workflow.edges,
            allNodeIds
          );

          const downstreamSorted = sorted.filter((id) =>
            downstreamNodeIds.has(id)
          );

          for (let i = 0; i < items.length; i++) {
            variables.set(`loop.${itemVar}`, items[i]);
            variables.set(`loop.${indexVar}`, i);

            for (const dNodeId of downstreamSorted) {
              const dNodeDef = nodeMap.get(dNodeId)!;
              const dContract = this.nodeRegistry.get(dNodeDef.type);

              if (!dContract) continue;

              const dUpstreamData = this.buildNodeInput(
                dNodeId,
                workflow.edges,
                variables
              );
              const dInput: NodeInput = { data: dUpstreamData };

              const dContext: ExecutionContext = {
                workflowId: workflow.id,
                executionId,
                variables: variables.child(""),
                credentials: this.credentialResolver,
                logger,
                nodeId: dNodeId,
              };

              const dStartedAt = Date.now();
              let dOutput: NodeOutput;

              try {
                if (dNodeDef.retry) {
                  dOutput = await this.retryExecutor.executeWithRetry(
                    () => dContract.execute(dInput, dContext),
                    dNodeDef.retry,
                    logger
                  );
                } else {
                  dOutput = await dContract.execute(dInput, dContext);
                }
              } catch (err) {
                const errorMsg =
                  err instanceof Error ? err.message : String(err);
                dOutput = { success: false, data: {}, error: errorMsg };
              }

              const dFinishedAt = Date.now();

              variables.set(`nodes.${dNodeId}`, dOutput);
              variables.set(`nodes.${dNodeId}.data`, dOutput.data);

              record.nodeExecutions.push({
                nodeId: dNodeId,
                nodeType: dNodeDef.type,
                status: dOutput.success ? "success" : "failed",
                input: dUpstreamData,
                output: dOutput.data,
                error: dOutput.error,
                startedAt: dStartedAt,
                finishedAt: dFinishedAt,
                retryCount: dNodeDef.retry
                  ? this.retryExecutor.lastAttemptCount - 1
                  : 0,
              });

              if (
                !dOutput.success &&
                (dNodeDef.onFailure ?? "abort") === "abort"
              ) {
                break;
              }
            }
          }

          for (const dNodeId of downstreamNodeIds) {
            processedNodes.add(dNodeId);
          }
        }

        this.historyStore.saveExecution(record);
      }

      const hasFailed = record.nodeExecutions.some(
        (ne) => ne.status === "failed"
      );
      record.status = hasFailed ? "partial" : "success";
    } catch (err) {
      record.status = "failed";
      record.error = err instanceof Error ? err.message : String(err);
    }

    record.finishedAt = Date.now();
    this.historyStore.saveExecution(record);
    return record;
  }

  async rerun(
    executionId: string,
    workflow: WorkflowDefinition
  ): Promise<ExecutionRecord> {
    const previous = this.historyStore.getExecution(executionId);
    if (!previous) {
      throw new Error(`Execution not found: ${executionId}`);
    }
    return this.execute(workflow, previous.triggerPayload);
  }

  private buildNodeInput(
    nodeId: NodeId,
    edges: EdgeDefinition[],
    variables: VariableScope
  ): Record<string, unknown> {
    const reverseAdj = buildReverseAdjacencyList(edges);
    const predecessors = reverseAdj.get(nodeId) ?? [];
    const data: Record<string, unknown> = {};

    for (const predId of predecessors) {
      const predOutput = variables.get(`nodes.${predId}.data`);
      if (predOutput && typeof predOutput === "object") {
        Object.assign(data, predOutput as Record<string, unknown>);
      }
    }

    data._predecessors = predecessors;
    return data;
  }
}
