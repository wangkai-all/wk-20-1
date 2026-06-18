import path from "path";
import Database from "better-sqlite3";
import type {
  ExecutionRecord,
  NodeExecutionRecord,
  ExecutionId,
  WorkflowId,
} from "../types";

interface ExecutionRow {
  id: string;
  workflowId: string;
  workflowVersion: number;
  status: string;
  triggerPayload: string;
  startedAt: number;
  finishedAt: number | null;
  error: string | null;
}

interface NodeExecutionRow {
  id: number;
  executionId: string;
  nodeId: string;
  nodeType: string;
  status: string;
  input: string;
  output: string | null;
  error: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  retryCount: number;
}

function rowToExecutionRecord(row: ExecutionRow, nodeExecutions: NodeExecutionRecord[]): ExecutionRecord {
  return {
    id: row.id,
    workflowId: row.workflowId,
    workflowVersion: row.workflowVersion,
    status: row.status as ExecutionRecord["status"],
    triggerPayload: JSON.parse(row.triggerPayload),
    startedAt: row.startedAt,
    finishedAt: row.finishedAt ?? undefined,
    error: row.error ?? undefined,
    nodeExecutions,
  };
}

function rowToNodeExecutionRecord(row: NodeExecutionRow): NodeExecutionRecord {
  return {
    nodeId: row.nodeId,
    nodeType: row.nodeType,
    status: row.status as NodeExecutionRecord["status"],
    input: JSON.parse(row.input),
    output: row.output ? JSON.parse(row.output) : undefined,
    error: row.error ?? undefined,
    startedAt: row.startedAt ?? undefined,
    finishedAt: row.finishedAt ?? undefined,
    retryCount: row.retryCount,
  };
}

export class HistoryStore {
  private db: Database.Database;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    const { mkdirSync } = require("fs");
    mkdirSync(dir, { recursive: true });

    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS executions (
        id TEXT PRIMARY KEY,
        workflowId TEXT NOT NULL,
        workflowVersion INTEGER NOT NULL,
        status TEXT NOT NULL,
        triggerPayload TEXT NOT NULL,
        startedAt INTEGER NOT NULL,
        finishedAt INTEGER,
        error TEXT
      )
    `);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS node_executions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        executionId TEXT NOT NULL,
        nodeId TEXT NOT NULL,
        nodeType TEXT NOT NULL,
        status TEXT NOT NULL,
        input TEXT NOT NULL,
        output TEXT,
        error TEXT,
        startedAt INTEGER,
        finishedAt INTEGER,
        retryCount INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (executionId) REFERENCES executions(id)
      )
    `);
  }

  saveExecution(record: ExecutionRecord): void {
    const existing = this.db
      .prepare("SELECT id FROM executions WHERE id = ?")
      .get(record.id) as { id: string } | undefined;

    const finishedAt = record.finishedAt ?? null;
    const error = record.error ?? null;

    if (existing) {
      this.db
        .prepare(
          "UPDATE executions SET workflowId = ?, workflowVersion = ?, status = ?, triggerPayload = ?, startedAt = ?, finishedAt = ?, error = ? WHERE id = ?"
        )
        .run(
          record.workflowId,
          record.workflowVersion,
          record.status,
          JSON.stringify(record.triggerPayload),
          record.startedAt,
          finishedAt,
          error,
          record.id
        );
    } else {
      this.db
        .prepare(
          "INSERT INTO executions (id, workflowId, workflowVersion, status, triggerPayload, startedAt, finishedAt, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(
          record.id,
          record.workflowId,
          record.workflowVersion,
          record.status,
          JSON.stringify(record.triggerPayload),
          record.startedAt,
          finishedAt,
          error
        );
    }

    this.db
      .prepare("DELETE FROM node_executions WHERE executionId = ?")
      .run(record.id);

    const insertNodeExec = this.db.prepare(
      "INSERT INTO node_executions (executionId, nodeId, nodeType, status, input, output, error, startedAt, finishedAt, retryCount) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );

    for (const ne of record.nodeExecutions) {
      insertNodeExec.run(
        record.id,
        ne.nodeId,
        ne.nodeType,
        ne.status,
        JSON.stringify(ne.input),
        ne.output ? JSON.stringify(ne.output) : null,
        ne.error ?? null,
        ne.startedAt ?? null,
        ne.finishedAt ?? null,
        ne.retryCount
      );
    }
  }

  getNodeExecutions(executionId: string): NodeExecutionRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM node_executions WHERE executionId = ? ORDER BY id ASC")
      .all(executionId) as NodeExecutionRow[];
    return rows.map(rowToNodeExecutionRecord);
  }

  getExecution(id: ExecutionId): ExecutionRecord | undefined {
    const row = this.db
      .prepare("SELECT * FROM executions WHERE id = ?")
      .get(id) as ExecutionRow | undefined;
    if (!row) return undefined;
    const nodeExecutions = this.getNodeExecutions(id);
    return rowToExecutionRecord(row, nodeExecutions);
  }

  listExecutions(workflowId?: WorkflowId, limit?: number): ExecutionRecord[] {
    let query = "SELECT * FROM executions";
    const params: (string | number)[] = [];

    if (workflowId) {
      query += " WHERE workflowId = ?";
      params.push(workflowId);
    }

    query += " ORDER BY startedAt DESC";

    if (limit) {
      query += " LIMIT ?";
      params.push(limit);
    }

    const rows = this.db.prepare(query).all(...params) as ExecutionRow[];
    return rows.map((row) => {
      const nodeExecutions = this.getNodeExecutions(row.id);
      return rowToExecutionRecord(row, nodeExecutions);
    });
  }

  close(): void {
    this.db.close();
  }
}
