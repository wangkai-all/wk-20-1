import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class ConditionNode implements NodeContract {
  type = "if" as const;
  category = "flow" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.condition !== "string") {
      return "config.condition must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    const condition = config.condition as string;

    try {
      const resolved = context.variables.resolve(condition);
      const fn = new Function("vars", `return (${resolved});`);
      const allVars = context.variables.getAll();
      const result = fn(allVars);
      const conditionResult = Boolean(result);

      return {
        success: true,
        data: {
          conditionResult,
          branch: conditionResult ? "true" : "false",
          ...(config.trueBranch != null ? { trueBranch: config.trueBranch } : {}),
          ...(config.falseBranch != null ? { falseBranch: config.falseBranch } : {}),
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, data: {}, error: message };
    }
  }
}
