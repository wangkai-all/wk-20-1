import type { RateLimitConfig } from "../types";

interface WorkflowRateState {
  active: number;
  timestamps: number[];
}

export class RateLimiter {
  private defaultMaxConcurrent: number;
  private defaultMaxPerMinute: number;
  private states: Map<string, WorkflowRateState> = new Map();

  constructor(defaults: RateLimitConfig) {
    this.defaultMaxConcurrent = defaults.maxConcurrent;
    this.defaultMaxPerMinute = defaults.maxPerMinute;
  }

  acquire(workflowId: string, limits?: RateLimitConfig): boolean {
    const maxConcurrent = limits?.maxConcurrent ?? this.defaultMaxConcurrent;
    const maxPerMinute = limits?.maxPerMinute ?? this.defaultMaxPerMinute;

    let state = this.states.get(workflowId);
    if (!state) {
      state = { active: 0, timestamps: [] };
      this.states.set(workflowId, state);
    }

    const now = Date.now();
    const oneMinuteAgo = now - 60_000;
    state.timestamps = state.timestamps.filter((ts) => ts > oneMinuteAgo);

    if (state.active >= maxConcurrent) {
      return false;
    }

    if (state.timestamps.length >= maxPerMinute) {
      return false;
    }

    state.active++;
    state.timestamps.push(now);
    return true;
  }

  release(workflowId: string): void {
    const state = this.states.get(workflowId);
    if (!state || state.active <= 0) return;
    state.active--;
  }

  getActiveCount(workflowId: string): number {
    const state = this.states.get(workflowId);
    return state?.active ?? 0;
  }
}
