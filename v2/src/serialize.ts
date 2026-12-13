export type GeneratedValue =
  | null
  | boolean
  | number
  | string
  | GeneratedValue[]
  | OrderedObject;

/**
 * An object whose entries keep their insertion order even when keys look like
 * array indices. `JSON.stringify` moves integer-like keys to the front, which
 * would break the source declaration order.
 */
export class OrderedObject {
  readonly entries: ReadonlyArray<readonly [string, GeneratedValue]>;

  constructor(entries: ReadonlyArray<readonly [string, GeneratedValue]>) {
    this.entries = entries;
  }
}

/** Converts ordered output to plain JS values (for library consumers/tests). */
export function toPlain(value: unknown): unknown {
  if (value instanceof OrderedObject) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of value.entries) out[key] = toPlain(child);
    return out;
  }
  if (Array.isArray(value)) return value.map(toPlain);
  return value;
}

/** Serializes output while preserving object key order. */
export function stringifyOrdered(value: unknown): string {
  if (value instanceof OrderedObject) {
    let out = "{";
    value.entries.forEach(([key, child], index) => {
      if (index > 0) out += ",";
      out += `${JSON.stringify(key)}:${stringifyOrdered(child)}`;
    });
    return `${out}}`;
  }
  if (Array.isArray(value)) {
    return `[${value.map(stringifyOrdered).join(",")}]`;
  }
  if (value === undefined) return "null";
  const encoded = JSON.stringify(value);
  return encoded === undefined ? "null" : encoded;
}
