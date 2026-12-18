import assert from "node:assert/strict";
import test from "node:test";
import {
  boundLocation,
  type Location,
  LocationMap,
  location,
  projectLocation,
  propertyLocation,
  sameLocation,
} from "./index.js";

test("location maps use the address, not its wrapper, copy or pointee", () => {
  const pair = { left: 1, right: 1 };
  const left = propertyLocation(pair, "left");
  const right = propertyLocation(pair, "right");
  const alias = projectLocation(left, value => value, value => value);
  const separate = location(1);
  const map = new LocationMap<Location<number> | undefined, number | undefined>();
  map.insert(left, alias, 1);
  map.insert(undefined, undefined, undefined);
  map.insert(right, right, 2);
  map.insert(separate, separate, 3);
  const retained = map.get(propertyLocation(pair, "left"));
  assert.ok(retained);
  assert.equal(retained.key, alias);
  retained.value = 42;
  assert.equal(map.get(left)?.value, 42);
  assert.equal(map.get(right)?.value, 2);
  assert.equal(map.get(separate)?.value, 3);
  assert.ok(map.get(undefined));
  assert.equal(map.get(propertyLocation({ left: 1 }, "left")), undefined);
  assert.equal(map.delete(alias), true);
  assert.equal(map.delete(left), false);
  assert.equal(map.get(right)?.value, 2);
  assert.throws(() => map.insert(right, right, 99), TypeError);
  assert.throws(() => map.insert(undefined, undefined, 99), TypeError);
  map.insert(left, left, 5);
  assert.throws(() => map.insert(left, left, 99), TypeError);
  assert.throws(() => map.insert(right, right, 99), TypeError);
  assert.deepEqual(map.keys().map(key => map.get(key)?.value), [undefined, 2, 3, 5]);
  assert.equal(map.delete(propertyLocation(pair, "right")), true);
  assert.equal(map.get(left)?.value, 5);
  assert.equal(map.delete(undefined), true);
  assert.equal(map.get(undefined), undefined);
});

test("a borrowed entry never reopens a stored key to resolve the original address", () => {
  const owner = { head: 3, tail: 4 };
  const head = propertyLocation(owner, "head");
  const tail = propertyLocation(owner, "tail");
  const copy: Location<number> = {
    get storageIdentity(): object { throw new Error("copied identity read"); },
    get storageKey(): string { throw new Error("copied field read"); },
    get value(): number { throw new Error("copied pointee read"); },
  };
  const map = new LocationMap<Location<number>, number>();
  map.insert(head, copy, 1);
  map.insert(tail, tail, 2);
  assert.equal(map.get(propertyLocation(owner, "head"))?.key === copy, true);
  assert.equal(map.keys()[0] === copy, true);
  assert.equal(map.delete(tail), true);
  assert.equal(map.delete(head), true);
});

test("field index equality agrees with native Map on both primary and additional slots", () => {
  const owner: Record<number, number> = {};
  const key = (index: number) => propertyLocation(owner, index);
  const map = new LocationMap<Location<number>, number>();
  for (const order of [[NaN, -0, 1], [1, NaN, -0]]) {
    for (const index of order) map.insert(key(index), key(index), index);
    assert.equal(map.get(key(0))?.value, -0);
    assert.equal(map.get(key(NaN))?.value, NaN);
    for (const index of order) assert.equal(map.delete(key(index)), true);
  }
});

test("mixed storage slots agree with independent location equality through every deletion order", () => {
  const marker = Symbol();
  const record = { [marker]: 7, 0: 7, "other": 7 };
  const root = () => boundLocation(record, () => record.other, value => { record.other = value; });
  const keys = [
    () => propertyLocation(record, marker),
    () => propertyLocation(record, 0),
    () => propertyLocation(record, "other"),
    root,
    () => undefined,
  ];
  const map = new LocationMap<Location<number> | undefined, number>();
  for (const first of keys) {
    for (const second of keys) {
      const expected: { key: Location<number> | undefined; value: number }[] = [];
      for (const select of [first, second, ...keys]) {
        const key = select();
        if (expected.some(entry => sameLocation(entry.key, key))) continue;
        const value = expected.length;
        map.insert(key, key, value);
        expected.push({ key, value });
      }
      const snapshot = map.keys();
      for (const select of [second, first, ...keys]) {
        const key = select();
        const index = expected.findIndex(entry => sameLocation(entry.key, key));
        assert.equal(map.delete(key), index >= 0);
        if (index >= 0) expected.splice(index, 1);
        const actual = map.keys();
        assert.equal(actual.length, expected.length);
        for (const [position, entry] of expected.entries()) {
          assert.equal(actual[position] === entry.key, true);
          assert.equal(map.get(entry.key)?.value, entry.value);
        }
      }
      assert.equal(snapshot.length, keys.length);
      for (const select of keys) map.insert(select(), select(), 0);
      map.clear();
      for (const select of keys) assert.equal(map.get(select()), undefined);
      assert.equal(map.keys().length, 0);
    }
  }
});
