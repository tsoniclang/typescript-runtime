import type { LocationIdentity } from "./memory/address.js";

type Field = PropertyKey | undefined;

interface Entry<Key, Value> {
  readonly key: Key;
  value: Value;
}

interface Slot<Key, Value> extends Entry<Key, Value> {
  readonly field: Field;
}

export class LocationMap<Key extends LocationIdentity | undefined, Value> {
  readonly #ordered = new Map<object | symbol | undefined, Slot<Key, Value>>();
  #additional: Map<object, Map<Field, symbol>> | undefined;

  get(address: Key): Entry<Key, Value> | undefined {
    const identity = address?.storageIdentity;
    const field = address?.storageKey;
    const first = this.#ordered.get(identity);
    if (first !== undefined && sameField(first.field, field)) return first;
    if (identity === undefined) return undefined;
    const token = this.#additional?.get(identity)?.get(field);
    return token === undefined ? undefined : this.#ordered.get(token);
  }

  insert(address: Key, key: Key, value: Value): void {
    const identity = address?.storageIdentity;
    const field = address?.storageKey;
    const first = this.#ordered.get(identity);
    let fields = identity === undefined ? undefined : this.#additional?.get(identity);
    if ((first !== undefined && sameField(first.field, field)) || fields?.has(field)) {
      throw new TypeError("Location already present");
    }
    if (first === undefined || identity === undefined) {
      this.#ordered.set(identity, { field, key, value });
      return;
    }
    const additional = this.#additional ??= new Map<object, Map<Field, symbol>>();
    if (fields === undefined) {
      fields = new Map();
      additional.set(identity, fields);
    }
    const token = Symbol();
    fields.set(field, token);
    this.#ordered.set(token, { field, key, value });
  }

  delete(address: Key): boolean {
    const identity = address?.storageIdentity;
    const field = address?.storageKey;
    const first = this.#ordered.get(identity);
    if (first !== undefined && sameField(first.field, field)) return this.#ordered.delete(identity);
    if (identity === undefined) return false;
    const additional = this.#additional;
    if (additional === undefined) return false;
    const fields = additional.get(identity);
    if (fields === undefined) return false;
    const token = fields.get(field);
    if (token === undefined) return false;
    fields.delete(field);
    if (fields.size === 0) additional.delete(identity);
    return this.#ordered.delete(token);
  }

  keys(): Key[] {
    const keys: Key[] = [];
    for (const entry of this.#ordered.values()) keys.push(entry.key);
    return keys;
  }

  clear(): void {
    this.#ordered.clear();
    this.#additional = undefined;
  }
}

function sameField(left: Field, right: Field): boolean {
  return left === right || Object.is(left, right);
}
