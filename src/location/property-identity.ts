import type { MemoryAddress } from "../memory/address.js";

export interface PropertyIdentity {
  readonly identity: object;
  readonly key: PropertyKey | undefined;
  readonly address?: MemoryAddress;
}

type ResolveProperty = (key: PropertyKey) => PropertyIdentity | undefined;
let views: WeakMap<object, ResolveProperty> | undefined;

export function retainPropertyIdentity(view: object, resolve: ResolveProperty): void {
  views ??= new WeakMap<object, ResolveProperty>();
  if (views.has(view)) throw new TypeError("A property view cannot change its storage identity.");
  views.set(view, resolve);
}

export function propertyIdentity(value: object, key: PropertyKey): PropertyIdentity {
  return retainedPropertyIdentity(value, key) ?? { identity: value, key };
}

export function retainedPropertyIdentity(value: object, key: PropertyKey): PropertyIdentity | undefined {
  return views?.get(value)?.(key);
}
