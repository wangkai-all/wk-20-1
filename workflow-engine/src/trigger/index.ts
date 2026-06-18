export { TriggerRegistry } from "./registry";
export { CronTrigger } from "./cron-trigger";
export { FileWatcherTrigger } from "./file-watcher-trigger";
export { WebhookTrigger } from "./webhook-trigger";
export { ManualTrigger } from "./manual-trigger";
export type { ManualTriggerHandle } from "./manual-trigger";

import { TriggerRegistry } from "./registry";
import { CronTrigger } from "./cron-trigger";
import { FileWatcherTrigger } from "./file-watcher-trigger";
import { WebhookTrigger } from "./webhook-trigger";
import { ManualTrigger } from "./manual-trigger";

export function createDefaultTriggerRegistry(): TriggerRegistry {
  const registry = new TriggerRegistry();
  registry.register(new CronTrigger());
  registry.register(new FileWatcherTrigger());
  registry.register(new WebhookTrigger());
  registry.register(new ManualTrigger());
  return registry;
}
