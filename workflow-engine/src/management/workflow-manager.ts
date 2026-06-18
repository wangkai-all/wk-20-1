import Database from "better-sqlite3";
import type { WorkflowDefinition, WorkflowId } from "../types";

interface WorkflowRow {
  id: string;
  name: string;
  version: number;
  definition: string;
  enabled: number;
  createdAt: number;
  updatedAt: number;
}

export class WorkflowManager {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.initializeSchema();
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        version INTEGER NOT NULL,
        definition TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        createdAt INTEGER NOT NULL,
        updatedAt INTEGER NOT NULL
      )
    `);
  }

  add(definition: WorkflowDefinition): void {
    const now = Date.now();
    const existing = this.db
      .prepare("SELECT version FROM workflows WHERE id = ? ORDER BY version DESC LIMIT 1")
      .get(definition.id) as { version: number } | undefined;

    const nextVersion = existing ? existing.version + 1 : definition.version;

    const updated: WorkflowDefinition = { ...definition, version: nextVersion };

    this.db.prepare(`
      INSERT INTO workflows (id, name, version, definition, enabled, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        version = excluded.version,
        definition = excluded.definition,
        enabled = excluded.enabled,
        updatedAt = excluded.updatedAt
    `).run(
      updated.id,
      updated.name,
      updated.version,
      JSON.stringify(updated),
      updated.enabled ? 1 : 0,
      now,
      now
    );
  }

  get(id: string): WorkflowDefinition | undefined {
    const row = this.db
      .prepare("SELECT * FROM workflows WHERE id = ? ORDER BY version DESC LIMIT 1")
      .get(id) as WorkflowRow | undefined;

    if (!row) return undefined;
    return JSON.parse(row.definition);
  }

  getVersion(id: string, version: number): WorkflowDefinition | undefined {
    const row = this.db
      .prepare("SELECT * FROM workflows WHERE id = ? AND version = ?")
      .get(id, version) as WorkflowRow | undefined;

    if (!row) return undefined;
    return JSON.parse(row.definition);
  }

  list(enabledOnly?: boolean): WorkflowDefinition[] {
    const rows = enabledOnly
      ? this.db.prepare("SELECT * FROM workflows WHERE enabled = 1 ORDER BY id, version DESC").all() as WorkflowRow[]
      : this.db.prepare("SELECT * FROM workflows ORDER BY id, version DESC").all() as WorkflowRow[];

    const latestMap = new Map<string, WorkflowDefinition>();
    for (const row of rows) {
      if (!latestMap.has(row.id)) {
        latestMap.set(row.id, JSON.parse(row.definition));
      }
    }

    return Array.from(latestMap.values());
  }

  enable(id: string): void {
    const now = Date.now();
    this.db.prepare("UPDATE workflows SET enabled = 1, updatedAt = ? WHERE id = ?").run(now, id);
  }

  disable(id: string): void {
    const now = Date.now();
    this.db.prepare("UPDATE workflows SET enabled = 0, updatedAt = ? WHERE id = ?").run(now, id);
  }

  remove(id: string): void {
    this.db.prepare("DELETE FROM workflows WHERE id = ?").run(id);
  }

  update(id: string, partial: Partial<WorkflowDefinition>): WorkflowDefinition {
    const existing = this.get(id);
    if (!existing) {
      throw new Error(`Workflow not found: ${id}`);
    }

    const merged: WorkflowDefinition = { ...existing, ...partial, id: existing.id };
    this.add(merged);
    return this.get(id)!;
  }
}
