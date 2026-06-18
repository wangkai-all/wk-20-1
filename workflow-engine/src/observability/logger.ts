export interface LogEntry {
  timestamp: number;
  level: 'info' | 'warn' | 'error';
  workflowId: string;
  executionId: string;
  nodeId?: string;
  message: string;
  data?: Record<string, unknown>;
}

interface LoggerOptions {
  workflowId: string;
  executionId: string;
  nodeId?: string;
  logToConsole?: boolean;
  logToFile?: string;
}

import * as fs from 'fs';

const MAX_BUFFER_SIZE = 10000;

const logBuffer: LogEntry[] = [];

function pushToBuffer(entry: LogEntry): void {
  if (logBuffer.length >= MAX_BUFFER_SIZE) {
    logBuffer.shift();
  }
  logBuffer.push(entry);
}

export class WorkflowLogger {
  private readonly workflowId: string;
  private readonly executionId: string;
  private readonly nodeId?: string;
  private readonly logToConsole: boolean;
  private readonly logToFile?: string;

  constructor(options: LoggerOptions) {
    this.workflowId = options.workflowId;
    this.executionId = options.executionId;
    this.nodeId = options.nodeId;
    this.logToConsole = options.logToConsole ?? true;
    this.logToFile = options.logToFile;
  }

  info(message: string, data?: Record<string, unknown>): void {
    this.writeLog('info', message, data);
  }

  warn(message: string, data?: Record<string, unknown>): void {
    this.writeLog('warn', message, data);
  }

  error(message: string, data?: Record<string, unknown>): void {
    this.writeLog('error', message, data);
  }

  withNodeId(nodeId: string): WorkflowLogger {
    return new WorkflowLogger({
      workflowId: this.workflowId,
      executionId: this.executionId,
      nodeId,
      logToConsole: this.logToConsole,
      logToFile: this.logToFile,
    });
  }

  static getLogs(filter?: {
    workflowId?: string;
    executionId?: string;
    level?: 'info' | 'warn' | 'error';
    limit?: number;
  }): LogEntry[] {
    let results = [...logBuffer];

    if (filter?.workflowId) {
      results = results.filter((e) => e.workflowId === filter.workflowId);
    }
    if (filter?.executionId) {
      results = results.filter((e) => e.executionId === filter.executionId);
    }
    if (filter?.level) {
      results = results.filter((e) => e.level === filter.level);
    }
    if (filter?.limit) {
      results = results.slice(-filter.limit);
    }

    return results;
  }

  private writeLog(
    level: 'info' | 'warn' | 'error',
    message: string,
    data?: Record<string, unknown>,
  ): void {
    const entry: LogEntry = {
      timestamp: Date.now(),
      level,
      workflowId: this.workflowId,
      executionId: this.executionId,
      message,
    };

    if (this.nodeId) {
      entry.nodeId = this.nodeId;
    }
    if (data) {
      entry.data = data;
    }

    pushToBuffer(entry);

    if (this.logToConsole) {
      const consoleFn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
      consoleFn(JSON.stringify(entry));
    }

    if (this.logToFile) {
      fs.appendFileSync(this.logToFile, JSON.stringify(entry) + '\n');
    }
  }
}
