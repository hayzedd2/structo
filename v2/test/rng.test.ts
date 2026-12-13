import { describe, expect, it } from "vitest";
import { createRng, createSeed, resolveSeed } from "../src/generator/rng.js";

describe("seeded RNG", () => {
  it("is deterministic for the same seed", () => {
    const a = createRng(1234);
    const b = createRng(1234);
    const first = Array.from({ length: 20 }, () => a.next());
    const second = Array.from({ length: 20 }, () => b.next());
    expect(first).toEqual(second);
  });

  it("produces different streams for different seeds", () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(a.next()).not.toBe(b.next());
  });

  it("keeps integers in range and booleans plausible", () => {
    const rng = createRng(99);
    for (let i = 0; i < 500; i++) {
      const n = rng.int(2, 4);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(4);
    }
    const trues = Array.from({ length: 1000 }, () => rng.bool(0.25)).filter(Boolean);
    expect(trues.length).toBeGreaterThan(150);
    expect(trues.length).toBeLessThan(350);
  });

  it("creates seeds in the uint32 range", () => {
    const seed = createSeed();
    expect(Number.isInteger(seed)).toBe(true);
    expect(seed).toBeGreaterThanOrEqual(0);
    expect(seed).toBeLessThanOrEqual(0xffff_ffff);
    expect(resolveSeed(seed)).toEqual({ seed, seedProvided: true });
    expect(resolveSeed(undefined).seedProvided).toBe(false);
  });
});
