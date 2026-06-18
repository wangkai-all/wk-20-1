import Handlebars from "handlebars";
import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class TransformNode implements NodeContract {
  type = "transform" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.template !== "string" && typeof config.expression !== "string") {
      return "config.template or config.expression must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;

    try {
      if (typeof config.template === "string") {
        const compiled = Handlebars.compile(config.template);
        const result = compiled(input.data);
        return { success: true, data: { content: result } };
      }

      if (typeof config.expression === "string") {
        const fn = new Function("data", `with(data) { return (${config.expression}); }`);
        const result = fn(input.data);
        return { success: true, data: { content: result } };
      }

      return { success: false, data: {}, error: "No template or expression provided" };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, data: {}, error: message };
    }
  }
}
