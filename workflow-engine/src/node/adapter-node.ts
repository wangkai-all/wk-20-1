import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class AdapterNode implements NodeContract {
  type = "adapter" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.service !== "string") {
      return "config.service must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    const service = config.service as string;
    const action = config.action as string | undefined;
    const params = config.params as Record<string, unknown> | undefined;

    context.logger.info(`Adapter call: ${service}.${action ?? "default"}`, {
      service,
      action,
      params,
    });

    return {
      success: true,
      data: {
        service,
        action: action ?? "default",
        result: null,
        mock: true,
      },
    };
  }
}
