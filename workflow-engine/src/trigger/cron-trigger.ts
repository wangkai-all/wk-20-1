import cron from "node-cron";
import type { TriggerContract, TriggerHandle, TriggerPayload } from "../types";

export class CronTrigger implements TriggerContract {
  type = "cron" as const;

  validate(config: Record<string, unknown>): string | null {
    const expression = config.expression;
    if (typeof expression !== "string" || expression.trim().length === 0) {
      return "config.expression must be a non-empty string";
    }
    if (!cron.validate(expression)) {
      return `Invalid cron expression: "${expression}"`;
    }
    return null;
  }

  start(
    config: Record<string, unknown>,
    callback: (payload: TriggerPayload) => void
  ): TriggerHandle {
    const expression = config.expression as string;
    const triggerId = config.triggerId as string;

    const task = cron.schedule(expression, () => {
      callback({
        triggerId,
        triggerType: this.type,
        data: {
          expression,
          firedAt: Date.now(),
        },
        timestamp: Date.now(),
      });
    });

    return {
      stop(): void {
        task.stop();
      },
    };
  }
}
