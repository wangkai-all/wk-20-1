import http from "http";
import https from "https";
import type { NodeContract, NodeInput, NodeOutput, ExecutionContext } from "../types";

export class HttpNode implements NodeContract {
  type = "http" as const;
  category = "action" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.url !== "string") {
      return "config.url must be a string";
    }
    if (typeof config.method !== "string") {
      return "config.method must be a string";
    }
    return null;
  }

  async execute(input: NodeInput, context: ExecutionContext): Promise<NodeOutput> {
    const config = input.data as Record<string, unknown>;
    let url = context.variables.resolveValue(config.url) as string;
    const method = (context.variables.resolveValue(config.method) as string).toUpperCase();
    const headers = (context.variables.resolveValue(config.headers ?? {}) as Record<string, string>) ?? {};
    const body = context.variables.resolveValue(config.body);
    const timeout = (config.timeout as number) ?? 30000;

    const credentialRef = config.credentialRef as string | undefined;
    if (credentialRef && context.credentials.has(credentialRef)) {
      const token = context.credentials.get(credentialRef);
      headers["Authorization"] = `Bearer ${token}`;
    }

    return new Promise<NodeOutput>((resolve) => {
      const timer = setTimeout(() => {
        resolve({ success: false, data: {}, error: `Request timed out after ${timeout}ms` });
      }, timeout);

      const urlObj = new URL(url);
      const lib = urlObj.protocol === "https:" ? https : http;

      const options: http.RequestOptions = {
        hostname: urlObj.hostname,
        port: urlObj.port || (urlObj.protocol === "https:" ? 443 : 80),
        path: urlObj.pathname + urlObj.search,
        method,
        headers,
      };

      const req = lib.request(options, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          clearTimeout(timer);
          const responseBody = Buffer.concat(chunks).toString("utf8");
          let parsedBody: unknown = responseBody;
          try {
            parsedBody = JSON.parse(responseBody);
          } catch {
            // keep as string
          }
          resolve({
            success: res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 300,
            data: {
              statusCode: res.statusCode,
              headers: res.headers as Record<string, unknown>,
              body: parsedBody,
            },
          });
        });
      });

      req.on("error", (err) => {
        clearTimeout(timer);
        resolve({ success: false, data: {}, error: err.message });
      });

      if (body !== undefined && body !== null && method !== "GET" && method !== "HEAD") {
        const payload = typeof body === "string" ? body : JSON.stringify(body);
        req.write(payload);
      }

      req.end();
    });
  }
}
