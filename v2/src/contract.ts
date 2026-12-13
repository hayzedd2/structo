export type Language = "typescript" | "go";

export interface ArrayLengthRange {
  min: number;
  max: number;
}

export interface GenerateOptions {
  source: string;
  count: number;
  language: Language;
  seed: number;
  seedProvided: boolean;
  arrayLength: ArrayLengthRange;
  nullProbability: number;
  omitProbability: number;
  maxDepth: number;
}

export interface GenerateInput {
  interface: string;
  count: number;
  language: string;
  seed?: number;
  arrayLength?: Partial<ArrayLengthRange>;
  nullProbability?: number;
  omitProbability?: number;
}

export interface GenerateResult {
  /** Generated JSON values with object key order preserved. */
  data: unknown;
  seed: number;
  language: Language;
  rootName: string;
}

export const LIMITS = {
  maxSourceLength: 100_000,
  minCount: 1,
  maxCount: 100,
  maxArrayLength: 20,
  maxDepth: 6,
} as const;

export const DEFAULTS = {
  /** Matches the old generator: rand.Intn(3) + 2 -> 2..4. */
  arrayLength: { min: 2, max: 4 },
  nullProbability: 0.2,
  omitProbability: 0.2,
  maxDepth: LIMITS.maxDepth,
} as const;
