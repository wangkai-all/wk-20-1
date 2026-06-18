export type NodeId = string;
export type WorkflowId = string;
export type ExecutionId = string;
export type CredentialId = string;
export type TriggerType = string;
export type NodeType = string;

export interface WorkflowDefinition {
  id: WorkflowId;
  name: string;
  version: number;
  description?: string;
  enabled: boolean;
  triggers: TriggerDefinition[];
  nodes: NodeDefinition[];
  edges: EdgeDefinition[];
  credentials?: Record<string, CredentialId>;
  concurrency?: number;
  rateLimit?: RateLimitConfig;
}

export interface TriggerDefinition {
  id: string;
  type: TriggerType;
  config: Record<string, unknown>;
}

export interface NodeDefinition {
  id: NodeId;
  type: NodeType;
  name?: string;
  config: Record<string, unknown>;
  retry?: RetryPolicy;
  onFailure?: 'abort' | 'continue' | 'skip';
}

export interface EdgeDefinition {
  from: NodeId;
  to: NodeId;
  condition?: string;
  label?: string;
}

export interface RetryPolicy {
  maxAttempts: number;
  delayMs: number;
  backoff: 'fixed' | 'exponential';
}

export interface RateLimitConfig {
  maxConcurrent: number;
  maxPerMinute: number;
}

export interface TriggerContract {
  type: TriggerType;
  validate(config: Record<string, unknown>): string | null;
  start(config: Record<string, unknown>, callback: (payload: TriggerPayload) => void): TriggerHandle;
}

export interface TriggerHandle {
  stop(): void;
}

export interface TriggerPayload {
  triggerId: string;
  triggerType: TriggerType;
  data: Record<string, unknown>;
  timestamp: number;
}

export interface NodeContract {
  type: NodeType;
  category: 'action' | 'flow';
  validate(config: Record<string, unknown>): string | null;
  execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput>;
}

export interface NodeInput {
  data: Record<string, unknown>;
  items?: unknown[];
}

export interface NodeOutput {
  success: boolean;
  data: Record<string, unknown>;
  items?: unknown[];
  error?: string;
}

export interface ExecutionContext {
  workflowId: WorkflowId;
  executionId: ExecutionId;
  variables: VariableScope;
  credentials: CredentialResolver;
  logger: ExecutionLogger;
  nodeId: NodeId;
}

export interface VariableScope {
  get(path: string): unknown;
  set(path: string, value: unknown): void;
  has(path: string): boolean;
  resolve(template: string): string;
  resolveValue(value: unknown): unknown;
  child(prefix: string): VariableScope;
  getAll(): Record<string, unknown>;
}

export interface CredentialResolver {
  get(key: string): string;
  has(key: string): boolean;
}

export interface ExecutionLogger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

export interface ExecutionRecord {
  id: ExecutionId;
  workflowId: WorkflowId;
  workflowVersion: number;
  status: 'running' | 'success' | 'failed' | 'partial';
  triggerPayload: TriggerPayload;
  startedAt: number;
  finishedAt?: number;
  nodeExecutions: NodeExecutionRecord[];
  error?: string;
}

export interface NodeExecutionRecord {
  nodeId: NodeId;
  nodeType: NodeType;
  status: 'pending' | 'running' | 'success' | 'failed' | 'skipped';
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
  retryCount: number;
}

export interface CredentialEntry {
  id: CredentialId;
  name: string;
  encryptedData: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowVersion {
  id: WorkflowId;
  version: number;
  definition: WorkflowDefinition;
  createdAt: number;
}
