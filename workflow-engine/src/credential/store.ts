import crypto from "crypto";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import type { CredentialId, CredentialEntry } from "../types";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_LENGTH = 32;

function deriveKey(source: string): Buffer {
  return crypto.createHash("sha256").update(source).digest();
}

function getDefaultEncryptionKey(): string {
  return os.hostname() + ":" + os.userInfo().username;
}

export class CredentialStore {
  private db: Database.Database;
  private encryptionKey: Buffer;

  constructor(dbPath: string, encryptionKey?: string) {
    const dir = path.dirname(dbPath);
    const { mkdirSync } = require("fs");
    mkdirSync(dir, { recursive: true });

    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS credentials (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        encryptedData TEXT NOT NULL,
        createdAt INTEGER NOT NULL,
        updatedAt INTEGER NOT NULL
      )
    `);

    const keySource = encryptionKey ?? getDefaultEncryptionKey();
    this.encryptionKey = deriveKey(keySource);
  }

  encrypt(text: string): string {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const combined = Buffer.concat([iv, authTag, encrypted]);
    return combined.toString("base64");
  }

  decrypt(encrypted: string): string {
    const combined = Buffer.from(encrypted, "base64");
    const iv = combined.subarray(0, IV_LENGTH);
    const authTag = combined.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = combined.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    const decipher = crypto.createDecipheriv(ALGORITHM, this.encryptionKey, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  }

  set(id: CredentialId, name: string, data: string): void {
    const now = Date.now();
    const encryptedData = this.encrypt(data);

    const existing = this.db.prepare("SELECT id FROM credentials WHERE id = ?").get(id);
    if (existing) {
      this.db
        .prepare("UPDATE credentials SET name = ?, encryptedData = ?, updatedAt = ? WHERE id = ?")
        .run(name, encryptedData, now, id);
    } else {
      this.db
        .prepare("INSERT INTO credentials (id, name, encryptedData, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)")
        .run(id, name, encryptedData, now, now);
    }
  }

  get(id: CredentialId): string | undefined {
    const row = this.db
      .prepare("SELECT encryptedData FROM credentials WHERE id = ?")
      .get(id) as Pick<CredentialEntry, "encryptedData"> | undefined;
    if (!row) {
      return undefined;
    }
    return this.decrypt(row.encryptedData);
  }

  has(id: CredentialId): boolean {
    const row = this.db.prepare("SELECT id FROM credentials WHERE id = ?").get(id);
    return row !== undefined;
  }

  delete(id: CredentialId): boolean {
    const result = this.db.prepare("DELETE FROM credentials WHERE id = ?").run(id);
    return result.changes > 0;
  }

  list(): Array<{ id: CredentialId; name: string; createdAt: number; updatedAt: number }> {
    const rows = this.db
      .prepare("SELECT id, name, createdAt, updatedAt FROM credentials ORDER BY createdAt ASC")
      .all() as Array<{ id: CredentialId; name: string; createdAt: number; updatedAt: number }>;
    return rows;
  }

  close(): void {
    this.db.close();
  }
}
