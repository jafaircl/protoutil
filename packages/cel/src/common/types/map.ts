import { create, isMessage, type Message, type MessageShape, ScalarType } from "@bufbuild/protobuf";
import type { ReflectMap } from "@bufbuild/protobuf/reflect";
import { AnySchema, anyPack, StructSchema, ValueSchema } from "@bufbuild/protobuf/wkt";
import type { AggregateSizer, AggregateSizeVisitor } from "./aggregate-sizer.js";
import { FoldableAggregateSizer } from "./aggregate-sizer.js";
import { anyValueType } from "./any-value.js";
import { Bool, False, True } from "./bool.js";
import { Double } from "./double.js";
import { err, valOrErr } from "./err.js";
import { formatVal } from "./format.js";
import { Int } from "./int.js";
import { BaseIterator } from "./iterator.js";
import { JSONStructType, JSONValueType } from "./json-value.js";
import { scalarFieldToValue } from "./pb/scalar.js";
import type { FieldDescription } from "./pb/type.js";
import type { Type as RefType, TypeAdapter, Val } from "./ref/index.js";
import { String as CelString } from "./string.js";
import type { Folder, Mapper, MutableMapper, Iterator as TraitIterator } from "./traits/index.js";
import { MapType, TypeType } from "./types.js";
import { Uint } from "./uint.js";
import { equal } from "./util.js";

/**
 * dynamicMap returns a traits.Mapper value with dynamic key, value pairs.
 */
export function dynamicMap(adapter: TypeAdapter, value: unknown): Mapper {
  if (isProtoStruct(value)) {
    return new BaseMap(
      adapter,
      value,
      () => Object.keys(value.fields ?? {}),
      (key) => recordValue(value.fields, key),
    );
  }
  if (value instanceof Map) {
    return nativeMap(adapter, value);
  }
  if (isRecord(value)) {
    return new BaseMap(
      adapter,
      value,
      () => Object.keys(value),
      (key) => recordValue(value, key),
    );
  }
  return new BaseMap(
    adapter,
    value,
    () => [],
    () => undefined,
  );
}

/**
 * jsonStructMap creates a mapper backed by a protobuf Struct.
 */
export function jsonStructMap(
  adapter: TypeAdapter,
  value: MessageShape<typeof StructSchema>,
): Mapper {
  return new BaseMap(
    adapter,
    value,
    () => Object.keys(value.fields),
    (key) => recordValue(value.fields, key),
  );
}

/**
 * refValMap returns a specialized mapper with CEL keys and values.
 */
export function refValMap(
  adapter: TypeAdapter,
  value: Map<Val, Val> | Record<string, Val>,
): Mapper {
  if (value instanceof Map) {
    return nativeMap(adapter, value);
  }
  return new BaseMap(
    adapter,
    value,
    () => Object.keys(value),
    (key) => recordValue(value, key),
  );
}

/**
 * stringInterfaceMap returns a specialized mapper with string keys and interface values.
 */
export function stringInterfaceMap(adapter: TypeAdapter, value: Record<string, unknown>): Mapper {
  return new BaseMap(
    adapter,
    value,
    () => Object.keys(value),
    (key) => recordValue(value, key),
  );
}

/**
 * stringStringMap returns a specialized mapper with string keys and values.
 */
export function stringStringMap(adapter: TypeAdapter, value: Record<string, string>): Mapper {
  return new BaseMap(
    adapter,
    value,
    () => Object.keys(value),
    (key) => recordValue(value, key),
  );
}

/**
 * protoMap returns a mapper for protobuf map values described by FieldDescription metadata.
 */
export function protoMap(
  adapter: TypeAdapter,
  value: Record<string, unknown>,
  keyType?: FieldDescription,
  valueType?: FieldDescription,
): Mapper {
  return new ProtoMap(adapter, value, keyType, valueType);
}

/**
 * reflectedMap adapts a Protobuf-ES reflected map without copying its entries.
 */
export function reflectedMap(adapter: TypeAdapter, value: ReflectMap): Mapper {
  const field = value.field();
  return new BaseMap(
    adapter,
    value,
    () => [...value.keys()].map((key) => reflectedMapKey(key, field.mapKey)),
    (key) => {
      const validKey =
        field.mapKey === ScalarType.STRING
          ? key instanceof CelString
          : field.mapKey === ScalarType.BOOL
            ? key instanceof Bool
            : key instanceof Int ||
              key instanceof Uint ||
              (key instanceof Double && Number.isInteger(key.value()));
      // ReflectMap.get reads its backing record directly; presence must be checked first.
      if (!validKey || !value.has(key.value())) {
        return undefined;
      }
      const element = value.get(key.value());
      return element !== undefined && field.mapKind === "scalar"
        ? scalarFieldToValue(element, field.scalar)
        : element;
    },
  );
}

/**
 * mutableMap constructs a mutable map from an adapter and a set of values.
 */
export function mutableMap(
  adapter: TypeAdapter,
  mutableValues: Map<Val, Val> = new Map(),
): MutableMapper {
  return new MutableMap(adapter, new Map(mutableValues));
}

/**
 * InsertMapKeyValueOptions describes a map insertion operation.
 */
export interface InsertMapKeyValueOptions {
  /** map contains the mutable or immutable map receiving the entry. */
  map: Mapper;

  /** key contains the CEL map key to insert. */
  key: Val;

  /** value contains the CEL map value to insert. */
  value: Val;
}

/**
 * insertMapKeyValue inserts a key-value pair, preserving mutable inputs and copying immutable maps.
 */
export function insertMapKeyValue(options: InsertMapKeyValueOptions): Val {
  if (typeof (options.map as { insert?: unknown }).insert === "function") {
    return (options.map as MutableMapper).insert(options.key, options.value);
  }
  if (options.map.find(options.key) !== undefined) {
    return err("insert failed: key %s already exists", formatVal(options.key));
  }

  const entries = new Map<Val, Val>();
  const iterator = options.map.iterator();
  while (iterator.hasNext() === True) {
    const key = iterator.next();
    entries.set(key, options.map.get(key));
  }
  entries.set(options.key, options.value);
  return refValMap(DefaultMapAdapter, entries);
}

/**
 * BaseMap is a generic immutable map implementation.
 */
export class BaseMap implements Mapper, AggregateSizeVisitor {
  /** aggregateSizeValue memoizes the recursive element count of an immutable map. */
  protected aggregateSizeValue?: number;

  /**
   * keyList caches the result of readKeys. Reading every key costs time in proportion to the map
   * size, so a key lookup must not cause it.
   */
  protected keyList?: unknown[];

  constructor(
    protected readonly adapter: TypeAdapter,
    protected readonly mapValue: unknown,
    private readonly readKeys: () => unknown[],
    protected readonly valueFor: (key: Val) => unknown,
  ) {}

  protected get keys(): unknown[] {
    if (this.keyList === undefined) {
      this.keyList = this.readKeys();
    }
    return this.keyList;
  }

  public contains(index: Val): Val {
    return this.find(index) !== undefined ? True : False;
  }

  public convertToNative(typeDesc?: unknown): unknown {
    if (typeDesc === undefined) {
      return this.mapValue;
    }
    if (typeDesc === anyValueType || typeDesc === AnySchema) {
      const json = this.convertToNative(JSONStructType);
      return anyPack(StructSchema, json as MessageShape<typeof StructSchema>);
    }
    if (typeDesc === JSONValueType || typeDesc === ValueSchema) {
      const json = this.convertToNative(JSONStructType);
      return create(ValueSchema, {
        kind: { case: "structValue", value: json as MessageShape<typeof StructSchema> },
      });
    }
    if (typeDesc === JSONStructType || typeDesc === StructSchema) {
      // A protobuf Struct already has the requested native representation.
      if (isProtoStruct(this.mapValue)) {
        return this.mapValue;
      }
      // CEL string keys such as __proto__ must remain data rather than changing the record prototype.
      const fields: Record<string, MessageShape<typeof ValueSchema>> = {};
      for (const rawKey of this.keys) {
        const key = this.adapter.nativeToValue(rawKey);
        if (!(key instanceof CelString)) {
          throw new Error("bad key type: JSON object keys must be strings");
        }
        Object.defineProperty(fields, key.value(), {
          value: this.get(key).convertToNative(ValueSchema),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      // Preserve the dictionary directly: copying message-valued maps can invoke __proto__ setters.
      const result = create(StructSchema);
      result.fields = fields;
      return result;
    }
    if (Array.isArray(typeDesc)) {
      throw new Error(`unsupported native conversion from '${MapType}' to an array`);
    }
    return Object.fromEntries(
      this.keys.map((rawKey) => {
        const key = this.adapter.nativeToValue(rawKey);
        const name = key.convertToType(new CelString("").type()) as CelString;
        return [name.value(), this.get(key).value()];
      }),
    );
  }

  public convertToType(typeVal: RefType): Val {
    switch (typeVal) {
      case MapType:
        return this;
      case TypeType:
        return MapType;
      default:
        return err("type conversion error from '%s' to '%s'", MapType, typeVal);
    }
  }

  public equal(other: Val): Val {
    if (!isMapper(other)) {
      return False;
    }
    if ((this.size() as Int).value() !== (other.size() as Int).value()) {
      return False;
    }
    for (const rawKey of this.keys) {
      const key = this.adapter.nativeToValue(rawKey);
      const otherVal = other.find(key);
      if (otherVal === undefined) {
        return False;
      }
      const thisVal = this.find(key);
      const valuesEqual =
        thisVal !== undefined &&
        otherVal !== undefined &&
        (() => {
          const result = equal(thisVal, otherVal);
          return result instanceof Bool && result.value();
        })();
      if (!valuesEqual) {
        return False;
      }
    }
    return True;
  }

  public find(key: Val): Val | undefined {
    const raw = this.valueFor(key);
    return raw === undefined ? undefined : this.adapter.nativeToValue(raw);
  }

  public get(key: Val): Val {
    const value = this.find(key);
    if (value === undefined) {
      return valOrErr(value, "no such key: %v", key);
    }
    return value;
  }

  public isZeroValue(): boolean {
    return this.keys.length === 0;
  }

  public iterator(): TraitIterator {
    return new MapIterator(this.adapter, this.keys);
  }

  public size(): Val {
    return new Int(this.keys.length);
  }

  /**
   * aggregateSize implements AggregateSizeVisitor.
   *
   * The result is memoized because immutable maps cannot change; mutating subclasses clear the
   * cache when an entry is inserted.
   */
  public aggregateSize(sizer: AggregateSizer): number {
    if (this.aggregateSizeValue !== undefined) {
      return this.aggregateSizeValue;
    }
    const folder = new FoldableAggregateSizer(sizer);
    this.fold(folder);
    this.aggregateSizeValue = folder.total;
    return folder.total;
  }

  public type(): RefType {
    return MapType;
  }

  public value(): unknown {
    return this.mapValue;
  }

  public fold(folder: Folder): void {
    for (const rawKey of this.keys) {
      const key = this.adapter.nativeToValue(rawKey);
      const value = this.find(key);
      if (!folder.foldEntry(rawKey, value?.value())) {
        break;
      }
    }
  }

  public toString(): string {
    const sb: string[] = [];
    this.format(sb);
    return sb.join("");
  }

  public format(sb: string[]): void {
    sb.push("{");
    this.keys.forEach((rawKey, index) => {
      if (index > 0) {
        sb.push(", ");
      }
      const key = this.adapter.nativeToValue(rawKey);
      sb.push(formatVal(key), ": ", formatVal(this.get(key)));
    });
    sb.push("}");
  }
}

/** DefaultMapAdapter preserves CEL values while copying an immutable mapper. */
const DefaultMapAdapter: TypeAdapter = {
  nativeToValue(value: unknown): Val {
    return value as Val;
  },
};

/**
 * ProtoMap adapts protobuf map fields and unwraps message-backed entries when needed.
 */
class ProtoMap extends BaseMap implements Mapper {
  constructor(
    adapter: TypeAdapter,
    value: Record<string, unknown>,
    keyType?: FieldDescription,
    private readonly valType?: FieldDescription,
  ) {
    super(
      adapter,
      value,
      () => Object.keys(value).map((key) => protoMapKey(key, keyType)),
      (key) => {
        const name = normalizeRecordKey(key);
        return Object.hasOwn(value, name) ? value[name] : undefined;
      },
    );
  }

  public override find(key: Val): Val | undefined {
    const raw = this.valueFor(key);
    if (raw === undefined) {
      return undefined;
    }
    if (this.valType?.isMessage() && isRecord(raw)) {
      const [unwrapped, , err] = this.valType.maybeUnwrapDynamic(raw as Message);
      if (!err) {
        return this.adapter.nativeToValue(unwrapped);
      }
    }
    return this.adapter.nativeToValue(raw);
  }
}

/** protoMapKey restores the protobuf scalar type erased by JavaScript record keys. */
function protoMapKey(key: string, keyType?: FieldDescription): unknown {
  const descriptor = keyType?.descriptor();
  if (!descriptor || descriptor.kind !== "field" || descriptor.fieldKind !== "scalar") {
    return key;
  }
  switch (descriptor.scalar) {
    case ScalarType.BOOL:
      return key === "true";
    case ScalarType.INT32:
    case ScalarType.INT64:
    case ScalarType.SINT32:
    case ScalarType.SINT64:
    case ScalarType.SFIXED32:
    case ScalarType.SFIXED64:
      return BigInt(key);
    case ScalarType.UINT32:
    case ScalarType.UINT64:
    case ScalarType.FIXED32:
    case ScalarType.FIXED64:
      return new Uint(BigInt(key));
    default:
      return key;
  }
}

/** reflectedMapKey preserves the CEL numeric family for reflected map keys. */
function reflectedMapKey(key: unknown, scalar: ScalarType): unknown {
  switch (scalar) {
    case ScalarType.INT32:
    case ScalarType.INT64:
    case ScalarType.SINT32:
    case ScalarType.SINT64:
    case ScalarType.SFIXED32:
    case ScalarType.SFIXED64:
      return BigInt(key as number | bigint);
    case ScalarType.UINT32:
    case ScalarType.UINT64:
    case ScalarType.FIXED32:
    case ScalarType.FIXED64:
      return new Uint(BigInt(key as number | bigint));
    default:
      return key;
  }
}

/**
 * MutableMap is an intermediate mutable map used while constructing immutable CEL maps.
 */
class MutableMap extends BaseMap implements MutableMapper {
  private readonly lookup: MapKeyLookup;

  constructor(
    adapter: TypeAdapter,
    private readonly mutableValues: Map<Val, Val>,
  ) {
    const lookup = new MapKeyLookup(adapter, mutableValues);
    super(
      adapter,
      mutableValues,
      () => [...mutableValues.keys()],
      (key) => lookup.find(key),
    );
    this.lookup = lookup;
  }

  public insert(k: Val, v: Val): Val {
    if (this.find(k) !== undefined) {
      return err("insert failed: key %v already exists", k);
    }
    this.mutableValues.set(k, v);
    this.lookup.add(k);
    this.keyList = undefined;
    this.aggregateSizeValue = undefined;
    return this;
  }

  public toImmutableMap(): Mapper {
    return refValMap(this.adapter, this.mutableValues);
  }
}

/** nativeMap adapts a JavaScript Map whose keys are primitives or CEL values. */
function nativeMap(adapter: TypeAdapter, value: Map<unknown, unknown>): Mapper {
  const lookup = new MapKeyLookup(adapter, value);
  return new BaseMap(
    adapter,
    value,
    () => [...value.keys()],
    (key) => lookup.find(key),
  );
}

/** MapKey is the primitive form of a CEL map key. Equal CEL keys have the same MapKey. */
type MapKey = string | boolean | bigint;

/**
 * mapKeyOf returns the primitive form of a CEL map key. CEL compares int, uint and double keys by
 * numeric value, so all integral numbers map to a bigint. It returns undefined for a value that
 * is not a valid map key.
 */
function mapKeyOf(key: Val): MapKey | undefined {
  if (key instanceof CelString) {
    return key.value();
  }
  if (key instanceof Bool) {
    return key.value();
  }
  if (key instanceof Int || key instanceof Uint) {
    return key.value();
  }
  if (key instanceof Double && Number.isInteger(key.value())) {
    return BigInt(key.value());
  }
  return undefined;
}

/**
 * MapKeyLookup finds CEL keys in a JavaScript Map without visiting every entry.
 *
 * A primitive Map key is found with Map.has. An object key, such as a CEL value, can only be
 * matched by value, so the first lookup that misses indexes the object keys by their MapKey.
 * After that, the Map must change only through add.
 */
class MapKeyLookup {
  private objectKeys?: Map<MapKey, unknown>;

  constructor(
    private readonly adapter: TypeAdapter,
    private readonly entries: Map<unknown, unknown>,
  ) {}

  public find(key: Val): unknown {
    const mapKey = mapKeyOf(key);
    if (mapKey === undefined) {
      return this.scan(key);
    }
    if (this.entries.has(mapKey)) {
      return this.entries.get(mapKey);
    }
    if (typeof mapKey === "bigint") {
      // An integral JavaScript number is also a CEL int key.
      const numberKey = Number(mapKey);
      if (BigInt(numberKey) === mapKey && this.entries.has(numberKey)) {
        return this.entries.get(numberKey);
      }
    }
    const objectKey = this.indexedObjectKeys().get(mapKey);
    if (objectKey === undefined) {
      return undefined;
    }
    return this.entries.get(objectKey);
  }

  /** add records a key that was added to the Map after the lookup was created. */
  public add(rawKey: unknown): void {
    if (this.objectKeys !== undefined) {
      this.indexObjectKey(this.objectKeys, rawKey);
    }
  }

  private indexedObjectKeys(): Map<MapKey, unknown> {
    if (this.objectKeys === undefined) {
      const objectKeys = new Map<MapKey, unknown>();
      for (const rawKey of this.entries.keys()) {
        this.indexObjectKey(objectKeys, rawKey);
      }
      this.objectKeys = objectKeys;
    }
    return this.objectKeys;
  }

  private indexObjectKey(objectKeys: Map<MapKey, unknown>, rawKey: unknown): void {
    if (typeof rawKey !== "object" || rawKey === null) {
      return;
    }
    const mapKey = mapKeyOf(this.adapter.nativeToValue(rawKey));
    if (mapKey !== undefined && !objectKeys.has(mapKey)) {
      objectKeys.set(mapKey, rawKey);
    }
  }

  /** scan compares a value that is not a valid map key against every key. */
  private scan(key: Val): unknown {
    for (const [rawKey, rawValue] of this.entries) {
      const same = equal(this.adapter.nativeToValue(rawKey), key);
      if (same instanceof Bool && same.value()) {
        return rawValue;
      }
    }
    return undefined;
  }
}

/**
 * MapIterator traverses the keys of a map in the map's stable iteration order.
 */
class MapIterator extends BaseIterator implements TraitIterator {
  private index = 0;

  constructor(
    private readonly adapter: TypeAdapter,
    private readonly keys: unknown[],
  ) {
    super();
  }

  public hasNext(): Val {
    return this.index < this.keys.length ? True : False;
  }

  public next(): Val {
    return this.adapter.nativeToValue(this.keys[this.index++]!);
  }
}

// JavaScript records have string keys; coercing other CEL keys changes map membership.
function recordValue(value: Record<string, unknown>, key: Val): unknown {
  return key instanceof CelString && Object.hasOwn(value, key.value())
    ? value[key.value()]
    : undefined;
}

function normalizeRecordKey(key: Val): string {
  if (key instanceof CelString) {
    return key.value();
  }
  return String(key.value());
}

function isProtoStruct(value: unknown): value is MessageShape<typeof StructSchema> {
  return isMessage(value) && value.$typeName === StructSchema.typeName;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !isMessage(value);
}

function isMapper(value: Val): value is Mapper {
  return (
    typeof (value as { find?: unknown }).find === "function" &&
    typeof (value as { size?: unknown }).size === "function" &&
    typeof (value as { iterator?: unknown }).iterator === "function"
  );
}
