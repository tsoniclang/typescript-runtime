# TypeScript Runtime For Tsonic

`@tsonic/typescript-runtime` contains the small ordinary-TypeScript runtime
surface required by `@tsonic/target-typescript` after semantic facts have been
lowered. It owns representations, not source-marker recognition or compiler
semantics.

The initial `Location<T>` API preserves typed pointer location identity:

```ts
const first = location(10);
const alias = first;
alias.value += 1;
console.log(first.value); // 11
```

Addressed object properties and indexed elements use `propertyLocation`, which
captures the base and key once while preserving reads and writes through the
original storage. `sameLocation` compares the underlying storage identity, so
separately created property locations for the same base and key compare equal.
An ordinary address stores just that pair. Only a registered memory view
can have a different storage identity from the object used for access.
Its identity is resolved once when taking the address, not on each read.

`LocationMap` indexes a location by storage identity and field, never by
wrapper or value. `get` borrows the entry for an in-place update. On a miss,
`insert(address, copiedKey, copiedValue)` appends a new entry. The address
determines the slot; `keys()` returns a snapshot of the stored keys in
insertion order. Only distinct fields sharing storage need a secondary index.

For a certified field whose object is always mutated in place,
`stablePropertyLocation` holds that object directly with the same owner and
key. The location is frozen, not its contents. A writable slot, a getter, or
an address backed by a memory view is not eligible. The caller must establish
stability across aliases before selecting this representation.

`hashObjectIdentity` owns stable process-local hashes for managed objects, with
zero for an absent object. Direct-object pointer lowering calls it without
constructing a raw address or allocating a wrapper. `hashLocation` derives a
hash from that same owner and identity, and
`projectLocation` preserves the identity while adapting reads and writes between
two statically selected value representations.

`keepAlive(value)` is a lexical managed-reachability barrier. It retains one
closed carrier for the current ECMAScript job using the standard WeakRef
constructor's kept-object rule, then releases that retention automatically.
It neither inspects the value nor pins a native address. It is not a global
root registry and does not authorize asynchronous foreign use after the job.
The guarded GC proof includes an omitted-barrier control and verifies both
transitive survival during the job and collection after it.

The [ECMAScript WeakRef constructor](https://tc39.es/ecma262/multipage/managing-memory.html#sec-weak-ref-constructor)
owns that job-local retention guarantee.

Layout-backed raw pointers retain live storage rather than a copied value:

```ts
const count = location(1);
const layout = int32Layout("little", 4, 4);
const raw = toRawPointer(count, layout);
const alias = reinterpretRawPointer(raw, layout);
if (alias !== undefined) alias.value = 7;
console.log(count.value);
```

The example prints `7`. Scalar codecs take explicit byte order, alignment, and
stride; width does not imply source alignment (`uint64Layout("little", 4, 8)`
represents an eight-byte value with four-byte alignment). Layout construction
rejects invalid dimensions. `offsetRawPointer` selects a byte position within the
retained pointee view; a narrower typed view can read or write those bytes using
the explicitly selected byte order. Nil, invalid integer offsets, misalignment
and out-of-bounds views fail deterministically. Equality and hashing use the
same location identity as typed pointers, including independent property
addresses and projected locations.

This is retained managed storage, not a native-address emulator. There is no
arbitrary-object raw constructor, integer/address registry, native pinning, or
implicit source-language layout inference. The target must select and prove
its exact codecs; generic aggregates and physical-address observations are not
certified merely because a `MemoryLayout<T>` can be declared.

`arrayAddressLayout(order, size, alignment, stride, elementLayout, count)`
retains an exact inline-array address shape without implementing array byte
storage. For example, a two-word layout retains count `2` and the word's
independent stride; a zero-sized array may retain an exact bigint count.
`toRawPointer` and `reinterpretRawPointer` preserve nil and location identity
without reading or enumerating array elements. Equivalent descriptors retain
the original address; different counts or child shapes remain distinct layout contracts.
Byte reads/writes reject before array-sized scratch allocation or source
mutation. Ordinary access to the original array is unchanged. This does not
infer a containing allocation from a pointer to one element, enlarge retained
storage or support array byte reinterpretation.

Boolean memory uses one byte with exact zero/one encodings. Float32 and float64
codecs preserve finite IEEE values, signed zero, subnormals and infinities with
explicit byte order; float32 writes round to the selected width. Invalid boolean
bytes and floating NaN reads/writes reject rather than invent a truth value or
normalize an unrepresentable NaN payload. Ordinary arithmetic remains separate
from this managed-memory boundary.

The supplied codec determines a scalar view's byte extent. A property location
alone does not establish its containing allocation. For a target-proved fixed
array, `arrayElementLocation(values, index, layout)` instead retains the complete
array: advancing the first element address by one stride reaches the second,
including addresses obtained independently before raw conversion. The allocation
preserves padding and reads/writes only the touched element window. Resizing or
changing its selected element layout rejects. The target must prove closure and
non-reassignment before selecting this representation. Aggregate object storage,
descriptor transport and native-address observations remain separate contracts.

For target-proven value records, `recordField` captures a typed field codec and
`recordLayout` combines those fields with a generated accessor-view constructor.
Whole-record writes update the original fields rather than replacing the
object; nested writes preserve existing nested-field aliases. Views address the
same storage, including stable equality and hashes for independently obtained
field locations. Field addresses obtained through such views retain the
containing allocation. Padding survives between accesses to the same
allocation. Narrow byte windows select intersecting fields with an ordered
index; they do not serialize every field of a wide record.
Every decoded write commits through its owning location, including records.
Consequently a `projectLocation` that creates a temporary physical record still
updates its logical source through the inverse conversion. The memory allocation
retains that projection's initial physical field identities while value reads
remain live; repeated view construction and logical replacement do not invent
new addresses. Projections returning existing storage retain its original field
aliases. Projected locations and computed views carry their own private
projection bit. A nested property inherits it from its parent. No global
registration is required, and ordinary locations still follow replacement
when resolving a field address. Nested writes commit the changed parent location.
No reflection, erased typed payload registry, or numeric address emulation is
involved. Pointer leaves and source-language descriptors require their own
admitted transport; integer-record codecs do not certify them.

`referenceLayout<T>` owns one statically typed managed-reference domain. Its
four- or eight-byte words retain opaque relocation tokens, not fabricated
native addresses. Relocation-aware byte copies preserve the referenced value;
nil is a zero word. Partial pointer-word copies, numeric observations of a
non-nil pointer and decoding through another domain reject explicitly. The
target must share the exact domain where source contracts require it; creating
two descriptors is not a proof that their erased TypeScript types agree.
This runtime capability does not certify cross-file target type transport or
source-language descriptor/lifetime integration.

`viewLocation(base, read, write)` retains the base location and lifetime without
reading it. Loads invoke only `read`, stores only `write`, and nil maps to nil.
An aligned retained one-past position can anchor a read-free empty view;
nonzero-sized element I/O still rejects there. This is not `projectLocation`,
whose conversions read/write the base value.

The target's `bindMemoryRecord` factory captures a closed set of typed pointers,
constructs explicit accessors, and registers their declared field identities.
It reads no fields and uses no reflection or dynamic property installation.
Ordinary forwarding accessors keep their own property identities. Nested
address formation respects an explicitly registered field alias, including
after the variable holding the surrounding record changes. Raw provenance is
retained per canonical identity/key for explicitly bound fields, so their
independently created aliases observe the same allocation. Ordinary accessors
do not authorize that association. A conflicting association throws instead of
overwriting an earlier address. This does not infer physical contiguity for
independently allocated fields or provide new array/descriptor byte codecs.
