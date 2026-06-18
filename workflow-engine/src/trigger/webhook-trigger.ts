import express from "express";
import type { Request, Response, NextFunction } from "express";
import type { TriggerContract, TriggerHandle, TriggerPayload } from "../types";

interface ServerEntry {
  app: express.Express;
  server: ReturnType<express.Express["listen"]>;
  refCount: number;
}

const servers: Map<number, ServerEntry> = new Map();

export class WebhookTrigger implements TriggerContract {
  type = "webhook" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.path !== "string" || !config.path.startsWith("/")) {
      return "config.path must be a string starting with '/'";
    }
    return null;
  }

  start(
    config: Record<string, unknown>,
    callback: (payload: TriggerPayload) => void
  ): TriggerHandle {
    const routePath = config.path as string;
    const triggerId = config.triggerId as string;
    const port = (config.port as number) ?? 3100;

    let entry = servers.get(port);

    if (!entry) {
      const app = express();
      app.use(express.json());
      app.use(express.urlencoded({ extended: true }));
      const server = app.listen(port);
      entry = { app, server, refCount: 0 };
      servers.set(port, entry);
    }

    entry.refCount++;

    const handler = (req: Request, res: Response, _next: NextFunction): void => {
      callback({
        triggerId,
        triggerType: "webhook",
        data: {
          path: routePath,
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.body,
          query: req.query as Record<string, string>,
        },
        timestamp: Date.now(),
      });
      res.status(200).json({ ok: true });
    };

    entry.app.post(routePath, handler);

    let stopped = false;

    return {
      stop(): void {
        if (stopped) return;
        stopped = true;

        const current = servers.get(port);
        if (current) {
          const routes = current.app._router.stack;
          const idx = routes.findIndex(
            (layer: any) =>
              layer.route &&
              layer.route.path === routePath &&
              layer.route.methods.post
          );
          if (idx !== -1) {
            routes.splice(idx, 1);
          }

          current.refCount--;
          if (current.refCount <= 0) {
            current.server.close();
            servers.delete(port);
          }
        }
      },
    };
  }
}
