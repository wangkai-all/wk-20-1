import type { TriggerContract, TriggerHandle, TriggerPayload } from "../types";

export interface ManualTriggerHandle extends TriggerHandle {
  fire(payload?: Record<string, unknown>): void;
}

export class ManualTrigger implements TriggerContract {
  type = "manual" as const;

  validate(_config: Record<string, unknown>): string | null {
    return null;
  }

  start(
    config: Record<string, unknown>,
    callback: (payload: TriggerPayload) => void
  ): ManualTriggerHandle {
    const triggerId = config.triggerId as string;
    let stopped = false;

    const handle: ManualTriggerHandle = {
      fire(payload?: Record<string, unknown>): void {
        if (stopped) return;
        callback({
          triggerId,
          triggerType: "manual",
          data: payload ?? { manual: true, firedAt: Date.now() },
          timestamp: Date.now(),
        });
      },
      stop(): void {
        stopped = true;
      },
    };

    return handle;
  }
}
