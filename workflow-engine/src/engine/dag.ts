import type { NodeId, EdgeDefinition, NodeDefinition } from "../types";

export function buildAdjacencyList(edges: EdgeDefinition[]): Map<NodeId, NodeId[]> {
  const adj = new Map<NodeId, NodeId[]>();
  for (const edge of edges) {
    if (!adj.has(edge.from)) {
      adj.set(edge.from, []);
    }
    adj.get(edge.from)!.push(edge.to);
  }
  return adj;
}

export function buildReverseAdjacencyList(edges: EdgeDefinition[]): Map<NodeId, NodeId[]> {
  const adj = new Map<NodeId, NodeId[]>();
  for (const edge of edges) {
    if (!adj.has(edge.to)) {
      adj.set(edge.to, []);
    }
    adj.get(edge.to)!.push(edge.from);
  }
  return adj;
}

export function topologicalSort(nodes: NodeDefinition[], edges: EdgeDefinition[]): NodeId[] {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree = new Map<NodeId, number>();
  const adj = buildAdjacencyList(edges);

  for (const id of nodeIds) {
    inDegree.set(id, 0);
  }

  for (const edge of edges) {
    if (nodeIds.has(edge.from) && nodeIds.has(edge.to)) {
      inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
    }
  }

  const queue: NodeId[] = [];
  for (const [id, degree] of inDegree) {
    if (degree === 0) {
      queue.push(id);
    }
  }

  const sorted: NodeId[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    sorted.push(current);
    const neighbors = adj.get(current) ?? [];
    for (const neighbor of neighbors) {
      if (!nodeIds.has(neighbor)) continue;
      const newDegree = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, newDegree);
      if (newDegree === 0) {
        queue.push(neighbor);
      }
    }
  }

  if (sorted.length !== nodeIds.size) {
    const remaining = [...nodeIds].filter((id) => !sorted.includes(id));
    throw new Error(`Cycle detected in workflow graph involving nodes: ${remaining.join(", ")}`);
  }

  return sorted;
}

export function getRootNodes(nodes: NodeDefinition[], edges: EdgeDefinition[]): NodeId[] {
  const targets = new Set(edges.map((e) => e.to));
  return nodes.filter((n) => !targets.has(n.id)).map((n) => n.id);
}

export function getConditionEdges(
  edges: EdgeDefinition[],
  nodeId: NodeId
): { trueEdges: EdgeDefinition[]; falseEdges: EdgeDefinition[] } {
  const trueEdges: EdgeDefinition[] = [];
  const falseEdges: EdgeDefinition[] = [];

  for (const edge of edges) {
    if (edge.from !== nodeId) continue;
    const condition = (edge.condition ?? edge.label ?? "").toLowerCase();
    if (condition === "true") {
      trueEdges.push(edge);
    } else if (condition === "false") {
      falseEdges.push(edge);
    }
  }

  return { trueEdges, falseEdges };
}
