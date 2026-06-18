import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

type NotifyLevel = "info" | "warn" | "error";

export class NotifyNode implements NodeContract {
  type = "notify" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.message !== "string") {
      return "config.message must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    const message = context.variables.resolveValue(config.message) as string;
    const level = (config.level as NotifyLevel) ?? "info";
    const channel = config.channel as string | undefined;

    const logData: Record<string, unknown> = { message, channel };
    switch (level) {
      case "warn":
        context.logger.warn(message, logData);
        break;
      case "error":
        context.logger.error(message, logData);
        break;
      default:
        context.logger.info(message, logData);
        break;
    }

    return {
      success: true,
      data: { message, level, channel },
    };
  }
}
