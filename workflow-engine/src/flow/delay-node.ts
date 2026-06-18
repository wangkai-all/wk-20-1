import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class DelayNode implements NodeContract {
  type = "delay" as const;
  category = "flow" as const;

  validate(config: Record<string, unknown>): string | null {
    if (
      typeof config.ms !== "number" &&
      typeof config.seconds !== "number" &&
      typeof config.minutes !== "number"
    ) {
      return "config.ms, config.seconds, or config.minutes must be a number";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    let ms: number;

    if (typeof config.ms === "number") {
      ms = config.ms;
    } else if (typeof config.seconds === "number") {
      ms = config.seconds * 1000;
    } else {
      ms = (config.minutes as number) * 60 * 1000;
    }

    await new Promise<void>((resolve) => setTimeout(resolve, ms));

    return {
      success: true,
      data: { delayedMs: ms },
    };
  }
}
