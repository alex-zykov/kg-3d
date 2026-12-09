import { describe, expect, it } from 'vitest';
import {
  bandsOverlap,
  clampToBand,
  computeBands,
  estimateBands,
  estimateRadius,
  resolveAuto,
} from '../src/layout/levels';
import { runLayout } from '../src/layout/force';

describe('levels bands', () => {
  it('produces non-overlapping bands with gap (legacy equal spacing)', () => {
    const bands = computeBands(3, { enabled: true, thickness: 2, gap: 3 });
    expect(bands).toHaveLength(4);
    expect(bandsOverlap(bands, 3)).toBe(false);
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i]!.rIn).toBeGreaterThanOrEqual(bands[i - 1]!.rOut + 3 - 1e-6);
    }
  });

  it('explicit radii produce stable bands (regression)', () => {
    const bands = computeBands(3, {
      enabled: true,
      thickness: 2.5,
      gap: 4,
      radii: [0, 14, 28, 42],
    });
    expect(bands[0]).toMatchObject({ rCenter: 0, rIn: 0, rOut: 1.25 });
    expect(bands[1]!.rCenter).toBeCloseTo(14);
    expect(bands[2]!.rCenter).toBeCloseTo(28);
    expect(bands[3]!.rCenter).toBeCloseTo(42);
    // Nesting: level 1 pushed out past level 0 shell + gap
    expect(bands[1]!.rIn).toBeGreaterThanOrEqual(bands[0]!.rOut + 4 - 1e-6);
    expect(bandsOverlap(bands, 4)).toBe(false);
  });

  it('thickness 0 puts rIn === rOut === rCenter', () => {
    const bands = computeBands(2, {
      enabled: true,
      thickness: 0,
      gap: 5,
      radii: [0, 10, 20],
    });
    for (const b of bands) {
      expect(b.rIn).toBe(b.rOut);
      expect(b.rIn).toBe(b.rCenter);
    }
    expect(bandsOverlap(bands, 5)).toBe(false);
  });

  it('clampToBand keeps radius inside the band', () => {
    const band = { level: 1, rIn: 8, rOut: 12, rCenter: 10 };
    const inside = clampToBand(10, 0, 0, band);
    expect(Math.hypot(inside.x, inside.y, inside.z)).toBeCloseTo(10);

    const tooFar = clampToBand(100, 0, 0, band);
    expect(Math.hypot(tooFar.x, tooFar.y, tooFar.z)).toBeCloseTo(12);

    const tooNear = clampToBand(1, 0, 0, band);
    expect(Math.hypot(tooNear.x, tooNear.y, tooNear.z)).toBeCloseTo(8);
  });
});

describe('estimateBands', () => {
  it('places a single level-0 node at the origin', () => {
    const bands = estimateBands(
      [{ level: 0, count: 1, maxSize: 2.2 }],
      { enabled: true, thickness: 2, gap: 3 },
    );
    expect(bands[0]!.rCenter).toBe(0);
    expect(estimateRadius({ level: 0, count: 1, maxSize: 2.2 }, resolveAuto(), 0)).toBe(0);
  });

  it('sizes shells from counts and never overlaps with gap', () => {
    const stats = [
      { level: 0, count: 5, maxSize: 2.2 },
      { level: 1, count: 35, maxSize: 1.3 },
      { level: 2, count: 28, maxSize: 1.5 },
      { level: 3, count: 30, maxSize: 1.1 },
    ];
    const gap = 4;
    const bands = estimateBands(stats, {
      enabled: true,
      thickness: 2.5,
      gap,
    });
    expect(bands).toHaveLength(4);
    expect(bands[0]!.rCenter).toBeGreaterThan(0); // 5 nodes → not centre-only
    expect(bandsOverlap(bands, gap)).toBe(false);
    for (let i = 1; i < bands.length; i++) {
      expect(bands[i]!.rIn).toBeGreaterThanOrEqual(bands[i - 1]!.rOut + gap - 1e-6);
    }
  });
});

describe('levels layout constraint', () => {
  it('keeps every node inside its band and bands do not overlap', () => {
    const levels = { enabled: true, thickness: 2, gap: 4 };
    const nodes = [];
    for (let level = 0; level < 4; level++) {
      for (let i = 0; i < 8; i++) {
        nodes.push({ id: `n${level}-${i}`, level, size: 1.2 });
      }
    }
    const links = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      if (i % 3 === 0) {
        links.push({ source: nodes[i]!.id, target: nodes[i + 1]!.id });
      }
    }

    const result = runLayout({
      nodes,
      links,
      ticks: 120,
      seed: 42,
      levels,
    });

    expect(result.bands).toHaveLength(4);
    expect(bandsOverlap(result.bands, 4)).toBe(false);

    for (const n of nodes) {
      const pos = result.positions.get(n.id)!;
      const r = Math.hypot(pos.x, pos.y, pos.z);
      const band = result.bands[n.level]!;
      expect(r).toBeGreaterThanOrEqual(band.rIn - 1e-4);
      expect(r).toBeLessThanOrEqual(band.rOut + 1e-4);
    }
  });

  it('single node on level 0 sits at the origin after layout', () => {
    const result = runLayout({
      nodes: [{ id: 'only', level: 0, size: 2 }],
      links: [],
      ticks: 40,
      seed: 1,
      levels: { enabled: true, thickness: 2, gap: 3 },
    });
    const pos = result.positions.get('only')!;
    expect(Math.hypot(pos.x, pos.y, pos.z)).toBeLessThan(1e-6);
    expect(result.bands[0]!.rCenter).toBe(0);
    expect(result.bands[0]!.rIn).toBe(0);
    expect(result.bands[0]!.rOut).toBe(0);
  });
});
