export interface Rng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number;
  /** Uniform float in [min, max) rounded to `decimals` places. */
  float(min: number, max: number, decimals?: number): number;
  /** `true` with probability `p` (default 0.5). */
  bool(p?: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** Fisher-Yates sample without replacement. */
  sample<T>(items: readonly T[], count: number): T[];
  digits(count: number): string;
}

/** Small, fast, deterministic PRNG (sfc32). */
export function createRng(seed: number): Rng {
  let [a, b, c, d] = seedState(seed >>> 0);

  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };

  // Discard the first few outputs so adjacent seeds diverge quickly.
  for (let i = 0; i < 12; i++) next();

  const int = (min: number, max: number): number => {
    if (max < min) throw new Error(`invalid range: ${min}..${max}`);
    return min + Math.floor(next() * (max - min + 1));
  };

  const bool = (p = 0.5): boolean => next() < p;

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error("cannot pick from an empty list");
    return items[Math.floor(next() * items.length)] as T;
  };

  const sample = <T>(items: readonly T[], count: number): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy.slice(0, Math.min(count, copy.length));
  };

  return {
    next,
    int,
    float: (min, max, decimals = 2) => {
      const value = min + next() * (max - min);
      const factor = 10 ** decimals;
      return Math.round(value * factor) / factor;
    },
    bool,
    pick,
    sample,
    digits: (count) => {
      let out = "";
      for (let i = 0; i < count; i++) out += String(int(0, 9));
      return out;
    },
  };
}

/** splitmix32 is used to turn a single 32-bit seed into four sfc32 words. */
function seedState(seed: number): [number, number, number, number] {
  let state = seed >>> 0;
  const split = (): number => {
    state = (state + 0x9e3779b9) | 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  };
  return [split(), split(), split(), split()];
}

/** Returns a random 32-bit seed using platform crypto when available. */
export function createSeed(): number {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === "function") {
    const words = new Uint32Array(1);
    cryptoApi.getRandomValues(words);
    return words[0]! >>> 0;
  }
  return (Math.random() * 0x1_0000_0000) >>> 0;
}

export function resolveSeed(seed: number | undefined): {
  seed: number;
  seedProvided: boolean;
} {
  if (seed === undefined) return { seed: createSeed(), seedProvided: false };
  return { seed: seed >>> 0, seedProvided: true };
}
