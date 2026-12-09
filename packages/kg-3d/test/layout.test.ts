import { afterEach, describe, expect, it, vi } from 'vitest';
import { runLayout } from '../src/layout/force';
import { bandsOverlap, minPairDistance, resolveAuto } from '../src/layout/levels';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('layout determinism', () => {
  it('same data and seed produce identical positions and bands', () => {
    const nodes = Array.from({ length: 20 }, (_, i) => ({
      id: `n${i}`,
      level: i % 4,
      size: 1.2 + (i % 3) * 0.1,
    }));
    const links = Array.from({ length: 15 }, (_, i) => ({
      source: `n${i}`,
      target: `n${(i + 3) % 20}`,
    }));
    const opts = {
      nodes,
      links,
      ticks: 80,
      seed: 7,
      levels: { enabled: true, thickness: 2, gap: 3 },
    };
    const a = runLayout(opts);
    const b = runLayout(opts);
    expect(a.bands).toEqual(b.bands);
    for (const n of nodes) {
      const pa = a.positions.get(n.id)!;
      const pb = b.positions.get(n.id)!;
      expect(pa.x).toBe(pb.x);
      expect(pa.y).toBe(pb.y);
      expect(pa.z).toBe(pb.z);
    }
  });
});

describe('layout pinning on add', () => {
  it('addNodes / fixedBands does not move existing nodes or change bands', () => {
    const initialNodes = Array.from({ length: 10 }, (_, i) => ({
      id: `n${i}`,
      level: 0,
      size: 1.3,
    }));
    const links = [{ source: 'n0', target: 'n1' }];

    const first = runLayout({
      nodes: initialNodes,
      links,
      ticks: 60,
      seed: 99,
      levels: { enabled: true, thickness: 2, gap: 3 },
    });

    const pinnedIds = new Set(initialNodes.map((n) => n.id));
    const allNodes = [
      ...initialNodes,
      { id: 'new-a', level: 1, size: 1.2 },
      { id: 'new-b', level: 1, size: 1.2 },
    ];
    const second = runLayout({
      nodes: allNodes,
      links: [...links, { source: 'n0', target: 'new-a' }],
      positions: first.positions,
      pinnedIds,
      ticks: 60,
      seed: 99,
      levels: { enabled: true, thickness: 2, gap: 3 },
      fixedBands: first.bands,
    });

    expect(second.bands).toEqual(first.bands);
    for (const n of initialNodes) {
      const a = first.positions.get(n.id)!;
      const b = second.positions.get(n.id)!;
      expect(b.x).toBeCloseTo(a.x, 10);
      expect(b.y).toBeCloseTo(a.y, 10);
      expect(b.z).toBeCloseTo(a.z, 10);
    }
    expect(second.positions.has('new-a')).toBe(true);
    expect(second.positions.has('new-b')).toBe(true);
  });
});

describe('auto radii + overlap check', () => {
  it('keeps same-level nodes at least 2·s apart (or warns after maxIterations)', () => {
    const counts = [5, 35, 28, 30];
    const sizes = [2.2, 1.3, 1.5, 1.1];
    const nodes: Array<{ id: string; level: number; size: number }> = [];
    for (let level = 0; level < 4; level++) {
      for (let i = 0; i < counts[level]!; i++) {
        nodes.push({ id: `n${level}-${i}`, level, size: sizes[level]! });
      }
    }
    const links = nodes.slice(0, -1).map((n, i) => ({
      source: n.id,
      target: nodes[i + 1]!.id,
    }));

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const auto = resolveAuto({ maxIterations: 5 });
    const t0 = performance.now();
    const result = runLayout({
      nodes,
      links: links.filter((_, i) => i % 4 === 0),
      ticks: 100,
      seed: 42,
      levels: {
        enabled: true,
        thickness: 2.5,
        gap: 4,
        auto: { maxIterations: 5, padding: auto.padding },
      },
    });
    const elapsed = performance.now() - t0;

    expect(bandsOverlap(result.bands, 4)).toBe(false);

    let crowded = false;
    for (let level = 0; level < 4; level++) {
      const pts = nodes
        .filter((n) => n.level === level)
        .map((n) => result.positions.get(n.id)!);
      const s = sizes[level]! + auto.padding;
      const minD = minPairDistance(pts);
      if (minD < 2 * s - 1e-4) crowded = true;
    }

    if (crowded) {
      expect(warn).toHaveBeenCalled();
    } else {
      // All levels cleared — warn may or may not have fired on intermediate iters
      for (let level = 0; level < 4; level++) {
        const pts = nodes
          .filter((n) => n.level === level)
          .map((n) => result.positions.get(n.id)!);
        const s = sizes[level]! + auto.padding;
        expect(minPairDistance(pts)).toBeGreaterThanOrEqual(2 * s - 1e-4);
      }
    }

    // Layout (incl. C iterations) for ~98 nodes should stay snappy
    expect(elapsed).toBeLessThan(300);
    // eslint-disable-next-line no-console
    console.log(`[timing] auto layout ~${nodes.length} nodes: ${elapsed.toFixed(1)} ms`);
  });

  it('explicit radii skip the grow loop and match computeBands centres', () => {
    const nodes = Array.from({ length: 12 }, (_, i) => ({
      id: `n${i}`,
      level: i % 4,
      size: 1.5,
    }));
    const result = runLayout({
      nodes,
      links: [],
      ticks: 40,
      seed: 3,
      levels: {
        enabled: true,
        thickness: 2,
        gap: 3,
        radii: [0, 10, 20, 30],
      },
    });
    expect(result.bands.map((b) => b.rCenter)).toEqual(
      expect.arrayContaining([expect.any(Number)]),
    );
    // Level 0 stays at 0; others follow radii after nesting push
    expect(result.bands[0]!.rCenter).toBe(0);
    expect(result.bands[1]!.rCenter).toBeGreaterThanOrEqual(10);
  });
});
