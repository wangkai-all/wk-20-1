import type { TriggerContract } from "../types";

export class TriggerRegistry {
  private triggers: Map<string, TriggerContract> = new Map();

  register(trigger: TriggerContract): void {
    this.triggers.set(trigger.type, trigger);
  }

  get(type: string): TriggerContract | undefined {
    return this.triggers.get(type);
  }

  getAll(): TriggerContract[] {
    return Array.from(this.triggers.values());
  }
}
