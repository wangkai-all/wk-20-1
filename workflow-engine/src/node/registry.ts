import type { NodeContract } from "../types";

export class NodeRegistry {
  private nodes: Map<string, NodeContract> = new Map();

  register(node: NodeContract): void {
    this.nodes.set(node.type, node);
  }

  get(type: string): NodeContract | undefined {
    return this.nodes.get(type);
  }

  getAll(): NodeContract[] {
    return Array.from(this.nodes.values());
  }
}
