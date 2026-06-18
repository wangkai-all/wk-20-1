import chokidar from "chokidar";
import type { TriggerContract, TriggerHandle, TriggerPayload } from "../types";

const DEFAULT_EVENTS = ["add", "change", "unlink"];

export class FileWatcherTrigger implements TriggerContract {
  type = "file_watcher" as const;

  validate(config: Record<string, unknown>): string | null {
    if (typeof config.path !== "string" || config.path.trim().length === 0) {
      return "config.path must be a non-empty string";
    }
    if (config.events !== undefined) {
      if (!Array.isArray(config.events)) {
        return "config.events must be a string array";
      }
      const valid = ["add", "addDir", "change", "unlink", "unlinkDir"];
      for (const evt of config.events) {
        if (typeof evt !== "string" || !valid.includes(evt)) {
          return `Invalid watch event: "${evt}"`;
        }
      }
    }
    return null;
  }

  start(
    config: Record<string, unknown>,
    callback: (payload: TriggerPayload) => void
  ): TriggerHandle {
    const watchPath = config.path as string;
    const triggerId = config.triggerId as string;
    const events = (config.events as string[] | undefined) ?? DEFAULT_EVENTS;

    const watcher = chokidar.watch(watchPath);

    for (const event of events) {
      (watcher as any).on(event, (file: string) => {
        callback({
          triggerId,
          triggerType: this.type,
          data: {
            path: watchPath,
            event,
            file,
          },
          timestamp: Date.now(),
        });
      });
    }

    return {
      stop(): void {
        watcher.close();
      },
    };
  }
}
