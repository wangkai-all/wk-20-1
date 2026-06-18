import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class ScriptNode implements NodeContract {
  type = "script" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.code !== "string") {
      return "config.code must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    const code = config.code as string;
    const timeout = (config.timeout as number) ?? 5000;

    try {
      const fn = new Function("input", "context", code);
      const result = await Promise.race([
        Promise.resolve(fn(input.data, context)),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Script timed out after ${timeout}ms`)), timeout)
        ),
      ]);
      return { success: true, data: { content: result } };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, data: {}, error: message };
    }
  }
}
