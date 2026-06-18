import type { VariableScope } from "../types";

const EXPRESSION_REGEX = /\{\{(.+?)\}\}/g;

export class VariableScopeImpl implements VariableScope {
  private store: Map<string, unknown>;
  private prefix: string;

  constructor(store?: Map<string, unknown>, prefix?: string) {
    this.store = store ?? new Map<string, unknown>();
    this.prefix = prefix ?? "";
  }

  private resolvePath(path: string): string {
    if (this.prefix.length === 0) {
      return path;
    }
    return `${this.prefix}.${path}`;
  }

  get(path: string): unknown {
    const fullPath = this.resolvePath(path);
    return this.store.get(fullPath);
  }

  set(path: string, value: unknown): void {
    const fullPath = this.resolvePath(path);
    this.store.set(fullPath, value);
  }

  has(path: string): boolean {
    const fullPath = this.resolvePath(path);
    return this.store.has(fullPath);
  }

  resolve(template: string): string {
    return template.replace(EXPRESSION_REGEX, (_match, expression: string) => {
      const trimmed = expression.trim();
      const value = this.store.get(trimmed);
      if (value === undefined) {
        return `{{${expression}}}`;
      }
      if (typeof value === "object" && value !== null) {
        return JSON.stringify(value);
      }
      return String(value);
    });
  }

  resolveValue(value: unknown): unknown {
    if (typeof value === "string") {
      if (EXPRESSION_REGEX.test(value)) {
        EXPRESSION_REGEX.lastIndex = 0;
        const hasSingleExpression =
          value.startsWith("{{") &&
          value.endsWith("}}") &&
          value.indexOf("{{") === value.lastIndexOf("{{");
        if (hasSingleExpression) {
          const inner = value.slice(2, -2).trim();
          const resolved = this.store.get(inner);
          if (resolved !== undefined) {
            return resolved;
          }
          return value;
        }
        return this.resolve(value);
      }
      return value;
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.resolveValue(item));
    }

    if (value !== null && typeof value === "object") {
      const result: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value)) {
        result[key] = this.resolveValue(val);
      }
      return result;
    }

    return value;
  }

  child(prefix: string): VariableScope {
    return new VariableScopeImpl(this.store, this.resolvePath(prefix));
  }

  getAll(): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const [key, value] of this.store) {
      if (this.prefix.length === 0) {
        result[key] = value;
      } else if (key.startsWith(`${this.prefix}.`)) {
        const localKey = key.slice(this.prefix.length + 1);
        result[localKey] = value;
      }
    }
    return result;
  }
}
