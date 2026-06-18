import type { CredentialResolver, CredentialId } from "../types";
import { CredentialStore } from "./store";

export { CredentialStore } from "./store";

export class CredentialResolverImpl implements CredentialResolver {
  private store: CredentialStore;
  private references: Map<string, CredentialId>;

  constructor(store: CredentialStore, references: Record<string, CredentialId>) {
    this.store = store;
    this.references = new Map(Object.entries(references));
  }

  get(key: string): string {
    const credentialId = this.references.get(key);
    if (credentialId === undefined) {
      throw new Error(`Credential reference "${key}" not found`);
    }
    const data = this.store.get(credentialId);
    if (data === undefined) {
      throw new Error(`Credential "${credentialId}" (referenced by "${key}") not found in store`);
    }
    return data;
  }

  has(key: string): boolean {
    const credentialId = this.references.get(key);
    if (credentialId === undefined) {
      return false;
    }
    return this.store.has(credentialId);
  }
}
