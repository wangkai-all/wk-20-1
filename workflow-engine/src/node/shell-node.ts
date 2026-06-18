import { exec } from "child_process";
import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class ShellNode implements NodeContract {
  type = "shell" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.command !== "string") {
      return "config.command must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    const command = context.variables.resolveValue(config.command) as string;
    const cwd = (config.cwd as string) ?? process.cwd();
    const timeout = (config.timeout as number) ?? 30000;
    const env = config.env as Record<string, string> | undefined;

    return new Promise<NodeOutput>((resolve) => {
      const timer = setTimeout(() => {
        resolve({ success: false, data: {}, error: `Command timed out after ${timeout}ms` });
      }, timeout);

      exec(
        command,
        { cwd, timeout, env: { ...process.env, ...env } },
        (error, stdout, stderr) => {
          clearTimeout(timer);
          const exitCode = error ? (error as NodeJS.ErrnoException).code ?? 1 : 0;
          resolve({
            success: !error,
            data: {
              stdout,
              stderr,
              exitCode,
            },
            error: error ? error.message : undefined,
          });
        }
      );
    });
  }
}
