import * as fs from 'fs';
import * as yaml from 'js-yaml';
import { WorkflowDefinition } from '../types';

export class YamlLoader {
  loadFile(filePath: string): WorkflowDefinition {
    const content = fs.readFileSync(filePath, 'utf-8');
    return this.loadString(content);
  }

  loadString(content: string): WorkflowDefinition {
    const parsed = yaml.load(content);
    const result = this.validate(parsed);
    if (!result.valid) {
      throw new Error(`Invalid workflow definition:\n${result.errors.join('\n')}`);
    }
    return parsed as WorkflowDefinition;
  }

  validate(definition: unknown): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    if (!definition || typeof definition !== 'object') {
      return { valid: false, errors: ['Definition must be an object'] };
    }

    const def = definition as Record<string, unknown>;

    if (typeof def.id !== 'string' || def.id.trim() === '') {
      errors.push('id is required and must be a non-empty string');
    }

    if (typeof def.name !== 'string' || def.name.trim() === '') {
      errors.push('name is required and must be a non-empty string');
    }

    if (def.version !== undefined && typeof def.version !== 'number') {
      errors.push('version must be a number');
    }

    if (def.enabled !== undefined && typeof def.enabled !== 'boolean') {
      errors.push('enabled must be a boolean');
    }

    if (!Array.isArray(def.triggers) || def.triggers.length === 0) {
      errors.push('triggers is required and must be a non-empty array');
    } else {
      (def.triggers as unknown[]).forEach((trigger, i) => {
        if (!trigger || typeof trigger !== 'object') {
          errors.push(`triggers[${i}] must be an object`);
          return;
        }
        const t = trigger as Record<string, unknown>;
        if (typeof t.id !== 'string' || t.id.trim() === '') {
          errors.push(`triggers[${i}].id is required and must be a non-empty string`);
        }
        if (typeof t.type !== 'string' || t.type.trim() === '') {
          errors.push(`triggers[${i}].type is required and must be a non-empty string`);
        }
        if (!t.config || typeof t.config !== 'object' || Array.isArray(t.config)) {
          errors.push(`triggers[${i}].config is required and must be an object`);
        }
      });
    }

    if (!Array.isArray(def.nodes) || def.nodes.length === 0) {
      errors.push('nodes is required and must be a non-empty array');
    } else {
      (def.nodes as unknown[]).forEach((node, i) => {
        if (!node || typeof node !== 'object') {
          errors.push(`nodes[${i}] must be an object`);
          return;
        }
        const n = node as Record<string, unknown>;
        if (typeof n.id !== 'string' || n.id.trim() === '') {
          errors.push(`nodes[${i}].id is required and must be a non-empty string`);
        }
        if (typeof n.type !== 'string' || n.type.trim() === '') {
          errors.push(`nodes[${i}].type is required and must be a non-empty string`);
        }
        if (!n.config || typeof n.config !== 'object' || Array.isArray(n.config)) {
          errors.push(`nodes[${i}].config is required and must be an object`);
        }
      });
    }

    if (!Array.isArray(def.edges)) {
      errors.push('edges is required and must be an array');
    } else {
      const nodeIds = new Set<string>(
        Array.isArray(def.nodes)
          ? (def.nodes as Record<string, unknown>[]).map(n => String(n.id))
          : []
      );

      (def.edges as unknown[]).forEach((edge, i) => {
        if (!edge || typeof edge !== 'object') {
          errors.push(`edges[${i}] must be an object`);
          return;
        }
        const e = edge as Record<string, unknown>;
        if (typeof e.from !== 'string' || e.from.trim() === '') {
          errors.push(`edges[${i}].from is required and must be a non-empty string`);
        } else if (!nodeIds.has(e.from)) {
          errors.push(`edges[${i}].from references unknown node ID: ${e.from}`);
        }
        if (typeof e.to !== 'string' || e.to.trim() === '') {
          errors.push(`edges[${i}].to is required and must be a non-empty string`);
        } else if (!nodeIds.has(e.to)) {
          errors.push(`edges[${i}].to references unknown node ID: ${e.to}`);
        }
      });
    }

    return { valid: errors.length === 0, errors };
  }

  saveFile(filePath: string, definition: WorkflowDefinition): void {
    const content = yaml.dump(definition);
    fs.writeFileSync(filePath, content, 'utf-8');
  }
}
