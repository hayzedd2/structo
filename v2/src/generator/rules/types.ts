import type { Field, PrimitiveKind } from "../../ir.js";
import type { Language } from "../../contract.js";
import type { Rng } from "../rng.js";

export type PrimitiveTarget = PrimitiveKind;

export interface RuleContext {
  field: Field;
  /** Resolved primitive kind being generated. */
  type: PrimitiveKind;
  /** Lowercased, camelCase/snake_case-aware field name tokens. */
  tokens: string[];
  /** All tokens concatenated, e.g. "createdAt" -> "createdat". */
  compact: string;
  /** Dot-separated path, e.g. "user.address.city". */
  path: string;
  parentName?: string;
  language: Language;
}

export interface NameRule {
  id: string;
  targets: readonly PrimitiveTarget[];
  /** Every one of these tokens must be present. */
  all?: readonly string[];
  /** The compact field name must equal one of these. */
  compact?: readonly string[];
  /** The final token must equal this. */
  last?: string;
  /** At least one of these tokens must be present. */
  any?: readonly string[];
  /** Tie-breaker among equally specific rules; higher wins. */
  priority?: number;
  generate: (ctx: RuleContext, rng: Rng) => unknown;
}

export function tokenizeFieldName(name: string): { tokens: string[]; compact: string } {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toLowerCase();
  const tokens = spaced === "" ? [] : spaced.split(/\s+/);
  return { tokens, compact: tokens.join("") };
}

/**
 * Returns a score when the rule matches, or null when it does not.
 * Specificity is driven by how many name constraints matched.
 */
export function scoreRule(
  rule: NameRule,
  ctx: RuleContext,
): number | null {
  if (!rule.targets.includes(ctx.type)) return null;

  let score = 0;
  let matched = false;
  let constrained = false;

  if (rule.all && rule.all.length > 0) {
    constrained = true;
    if (!rule.all.every((token) => ctx.tokens.includes(token))) return null;
    score += rule.all.length * 30;
    matched = true;
  }

  if (rule.compact && rule.compact.length > 0) {
    constrained = true;
    if (!rule.compact.includes(ctx.compact)) return null;
    score += 60;
    matched = true;
  }

  if (rule.last) {
    constrained = true;
    if (ctx.tokens[ctx.tokens.length - 1] !== rule.last) return null;
    score += 15;
    matched = true;
  }

  if (rule.any && rule.any.length > 0) {
    constrained = true;
    if (!rule.any.some((token) => ctx.tokens.includes(token))) return null;
    score += 10;
    matched = true;
  }

  if (!constrained || !matched) return null;
  return score + (rule.priority ?? 0);
}
