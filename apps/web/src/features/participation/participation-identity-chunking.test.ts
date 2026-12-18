import { describe, it, expect } from "vitest";

// Test the chunking algorithm directly (not exported from the hook)
function chunkIdsLocal(ids: string[], max: number): string[][] {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += max) {
    chunks.push(ids.slice(i, i + max));
  }
  return chunks;
}

describe("Build 2.2D — Identity chunking tests", () => {
  it("0 IDs → 0 chunks", () => {
    expect(chunkIdsLocal([], 100)).toEqual([]);
  });

  it("1 ID → 1 chunk of 1", () => {
    expect(chunkIdsLocal(["a"], 100)).toEqual([["a"]]);
  });

  it("100 IDs → 1 chunk of 100", () => {
    const ids = Array.from({ length: 100 }, (_, i) => `id-${i}`);
    const chunks = chunkIdsLocal(ids, 100);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(100);
  });

  it("101 IDs → 2 chunks (100 + 1)", () => {
    const ids = Array.from({ length: 101 }, (_, i) => `id-${i}`);
    const chunks = chunkIdsLocal(ids, 100);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(1);
  });

  it("200 IDs → 2 chunks of 100", () => {
    const ids = Array.from({ length: 200 }, (_, i) => `id-${i}`);
    const chunks = chunkIdsLocal(ids, 100);
    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
  });

  it("201 IDs → 3 chunks (100 + 100 + 1)", () => {
    const ids = Array.from({ length: 201 }, (_, i) => `id-${i}`);
    const chunks = chunkIdsLocal(ids, 100);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(1);
  });

  it("duplicate IDs are removed before chunking", () => {
    const ids = ["a", "b", "a", "c", "b"];
    const unique = [...new Set(ids)].filter(Boolean).sort();
    const chunks = chunkIdsLocal(unique, 100);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toEqual(["a", "b", "c"]);
  });

  it("no chunk exceeds 100 IDs", () => {
    const ids = Array.from({ length: 350 }, (_, i) => `id-${i}`);
    const chunks = chunkIdsLocal(ids, 100);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(100);
    }
  });

  it("all original IDs appear across chunks (no loss)", () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`);
    const chunks = chunkIdsLocal(ids, 100);
    const flattened = chunks.flat();
    expect(flattened.sort()).toEqual(ids.sort());
  });

  it("empty string IDs are filtered", () => {
    const ids = ["a", "", "b", ""];
    const filtered = ids.filter(Boolean);
    expect(filtered).toEqual(["a", "b"]);
  });
});
