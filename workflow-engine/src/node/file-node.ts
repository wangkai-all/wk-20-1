import fs from "fs";
import path from "path";
import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

type FileOperation = "read" | "write" | "append" | "delete";

export class FileNode implements NodeContract {
  type = "file" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (config.operation !== "read" && config.operation !== "write" && config.operation !== "append" && config.operation !== "delete") {
      return "config.operation must be 'read', 'write', 'append', or 'delete'";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    const operation = config.operation as FileOperation;
    const filePath = context.variables.resolveValue(config.path) as string;
    const encoding = (config.encoding as BufferEncoding) ?? "utf8";

    try {
      switch (operation) {
        case "read": {
          const content = fs.readFileSync(filePath, encoding);
          return { success: true, data: { content } };
        }
        case "write": {
          const dir = path.dirname(filePath);
          fs.mkdirSync(dir, { recursive: true });
          const content = input.data.content as string;
          fs.writeFileSync(filePath, content, encoding);
          return { success: true, data: { path: filePath, operation } };
        }
        case "append": {
          const dir = path.dirname(filePath);
          fs.mkdirSync(dir, { recursive: true });
          const content = input.data.content as string;
          fs.appendFileSync(filePath, content, encoding);
          return { success: true, data: { path: filePath, operation } };
        }
        case "delete": {
          fs.unlinkSync(filePath);
          return { success: true, data: { path: filePath, operation } };
        }
        default:
          return { success: false, data: {}, error: `Unknown operation: ${operation}` };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { success: false, data: {}, error: message };
    }
  }
}
