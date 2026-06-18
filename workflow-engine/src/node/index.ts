export { NodeRegistry } from "./registry";
export { HttpNode } from "./http-node";
export { FileNode } from "./file-node";
export { ShellNode } from "./shell-node";
export { NotifyNode } from "./notify-node";
export { TransformNode } from "./transform-node";
export { ScriptNode } from "./script-node";
export { AdapterNode } from "./adapter-node";

import { NodeRegistry } from "./registry";
import { HttpNode } from "./http-node";
import { FileNode } from "./file-node";
import { ShellNode } from "./shell-node";
import { NotifyNode } from "./notify-node";
import { TransformNode } from "./transform-node";
import { ScriptNode } from "./script-node";
import { AdapterNode } from "./adapter-node";

export function createDefaultNodeRegistry(): NodeRegistry {
  const registry = new NodeRegistry();
  registry.register(new HttpNode());
  registry.register(new FileNode());
  registry.register(new ShellNode());
  registry.register(new NotifyNode());
  registry.register(new TransformNode());
  registry.register(new ScriptNode());
  registry.register(new AdapterNode());
  return registry;
}
