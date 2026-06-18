import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class LoopNode implements NodeContract {
  type = "loop" as const;
  category = "flow" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.itemsPath !== "string" && typeof config.count !== "number") {
      return "config.itemsPath must be a string or config.count must be a number";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    let items: unknown[];

    if (typeof config.itemsPath === "string") {
      const resolved = context.variables.get(config.itemsPath);
      if (!Array.isArray(resolved)) {
        return {
          success: false,
          data: {},
          error: `Resolved value at "${config.itemsPath}" is not an array`,
        };
      }
      items = resolved;
    } else {
      const count = config.count as number;
      items = Array.from({ length: count }, (_, i) => i);
    }

    return {
      success: true,
      data: {
        items,
        index: 0,
        total: items.length,
        currentItem: items[0],
        itemVar: (config.itemVar as string) ?? "item",
        indexVar: (config.indexVar as string) ?? "index",
      },
    };
  }
}
