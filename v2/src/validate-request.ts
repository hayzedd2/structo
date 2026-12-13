import { DEFAULTS, LIMITS } from "./contract.js";
import type { ArrayLengthRange, GenerateOptions, Language } from "./contract.js";
import { StructoError, fieldIssue } from "./errors.js";
import { resolveSeed } from "./generator/rng.js";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new StructoError("request body must be a JSON object", {
      code: "invalid_body",
    });
  }
  return value as UnknownRecord;
}

function optionalNumber(
  record: UnknownRecord,
  key: string,
  options: { min: number; max: number; integer?: boolean },
): number | undefined {
  const value = record[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new StructoError(`"${key}" must be a finite number`, {
      code: "invalid_field",
      fields: [fieldIssue(key, "must be a finite number")],
    });
  }
  if (options.integer && !Number.isInteger(value)) {
    throw new StructoError(`"${key}" must be an integer`, {
      code: "invalid_field",
      fields: [fieldIssue(key, "must be an integer")],
    });
  }
  if (value < options.min || value > options.max) {
    throw new StructoError(
      `"${key}" must be between ${options.min} and ${options.max}`,
      {
        code: "invalid_field",
        fields: [fieldIssue(key, `must be between ${options.min} and ${options.max}`)],
      },
    );
  }
  return value;
}

function parseArrayLength(value: unknown): ArrayLengthRange {
  if (value === undefined || value === null) return { ...DEFAULTS.arrayLength };
  const record = asRecord(value);
  const min = optionalNumber(record, "min", {
    min: 0,
    max: LIMITS.maxArrayLength,
    integer: true,
  });
  const max = optionalNumber(record, "max", {
    min: 0,
    max: LIMITS.maxArrayLength,
    integer: true,
  });
  const resolvedMin = min ?? DEFAULTS.arrayLength.min;
  const resolvedMax = max ?? DEFAULTS.arrayLength.max;
  if (resolvedMin > resolvedMax) {
    throw new StructoError('"arrayLength.min" must not be greater than "max"', {
      code: "invalid_field",
      fields: [fieldIssue("arrayLength", "min must be <= max")],
    });
  }
  return { min: resolvedMin, max: resolvedMax };
}

export function normalizeLanguage(value: unknown): Language {
  if (typeof value !== "string" || value.trim() === "") {
    throw new StructoError('"language" is required', {
      code: "invalid_field",
      fields: [fieldIssue("language", "is required")],
    });
  }
  switch (value.trim().toLowerCase()) {
    case "typescript":
    case "ts":
      return "typescript";
    case "golang":
    case "go":
      return "go";
    default:
      throw new StructoError(
        `unsupported language "${value}"; expected "typescript" or "go"`,
        {
          code: "unsupported_language",
          fields: [fieldIssue("language", `unsupported language "${value}"`)],
        },
      );
  }
}

/**
 * Validates a raw request body and resolves its optional seed.
 */
export function readSeed(input: unknown): { seed: number; seedProvided: boolean } {
  const record = asRecord(input);
  const seed = optionalNumber(record, "seed", {
    min: 0,
    max: 0xffff_ffff,
    integer: true,
  });
  return resolveSeed(seed);
}

/**
 * Validates a raw request body into fully-resolved generation options.
 */
export function parseGenerateInput(
  input: unknown,
  resolvedSeed: number,
  seedProvided: boolean,
): GenerateOptions {
  const record = asRecord(input);

  const source = record.interface;
  if (typeof source !== "string" || source.trim() === "") {
    throw new StructoError('"interface" is required', {
      code: "invalid_field",
      fields: [fieldIssue("interface", "is required")],
    });
  }
  if (source.length > LIMITS.maxSourceLength) {
    throw new StructoError(
      `"interface" must be at most ${LIMITS.maxSourceLength} characters`,
      {
        code: "invalid_field",
        fields: [fieldIssue("interface", "input is too large")],
      },
    );
  }

  const count = optionalNumber(record, "count", {
    min: LIMITS.minCount,
    max: LIMITS.maxCount,
    integer: true,
  });
  if (count === undefined) {
    throw new StructoError('"count" is required', {
      code: "invalid_field",
      fields: [fieldIssue("count", "is required")],
    });
  }

  const nullProbability =
    optionalNumber(record, "nullProbability", { min: 0, max: 1 }) ??
    DEFAULTS.nullProbability;
  const omitProbability =
    optionalNumber(record, "omitProbability", { min: 0, max: 1 }) ??
    DEFAULTS.omitProbability;

  return {
    source,
    count,
    language: normalizeLanguage(record.language),
    seed: resolvedSeed,
    seedProvided,
    arrayLength: parseArrayLength(record.arrayLength),
    nullProbability,
    omitProbability,
    maxDepth: DEFAULTS.maxDepth,
  };
}
