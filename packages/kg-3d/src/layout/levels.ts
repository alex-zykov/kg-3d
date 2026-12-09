import type { LevelBand, LevelStat, LevelsAutoOptions, LevelsOptions } from '../types';

const DEFAULT_THICKNESS = 2;
const DEFAULT_GAP = 3;
const DEFAULT_SPACING = 12;

export const DEFAULT_AUTO: Required<LevelsAutoOptions> = {
  padding: 1.5,
  fill: 0.5,
  headroom: 1.2,
  growFactor: 1.15,
  maxIterations: 5,
  minRadius: 4,
};

export function resolveAuto(auto?: LevelsAutoOptions): Required<LevelsAutoOptions> {
  return {
    padding: auto?.padding ?? DEFAULT_AUTO.padding,
    fill: auto?.fill ?? DEFAULT_AUTO.fill,
    headroom: auto?.headroom ?? DEFAULT_AUTO.headroom,
    growFactor: auto?.growFactor ?? DEFAULT_AUTO.growFactor,
    maxIterations: auto?.maxIterations ?? DEFAULT_AUTO.maxIterations,
    minRadius: auto?.minRadius ?? DEFAULT_AUTO.minRadius,
  };
}

/**
 * Compute non-overlapping shell bands for levels 0..maxLevel from explicit radii
 * (or the legacy equal-spacing fallback when radii are omitted).
 */
export function computeBands(maxLevel: number, options: LevelsOptions): LevelBand[] {
  const thickness = options.thickness ?? DEFAULT_THICKNESS;
  const gap = options.gap ?? DEFAULT_GAP;
  const bands: LevelBand[] = [];

  if (options.radii && options.radii.length > 0) {
    for (let level = 0; level <= maxLevel; level++) {
      const rCenter = options.radii[level] ?? level * DEFAULT_SPACING;
      bands.push(bandFromCenter(level, rCenter, thickness));
    }
    return enforceNesting(bands, gap);
  }

  // Legacy equal-spacing fallback (used only when callers pass no radii and skip estimateBands)
  for (let level = 0; level <= maxLevel; level++) {
    if (level === 0) {
      const half = thickness / 2;
      bands.push({
        level: 0,
        rIn: 0,
        rOut: thickness === 0 ? 0 : half,
        rCenter: 0,
      });
      continue;
    }
    const prev = bands[level - 1]!;
    const rIn = prev.rOut + gap;
    const rOut = thickness === 0 ? rIn : rIn + thickness;
    const rCenter = thickness === 0 ? rIn : (rIn + rOut) / 2;
    bands.push({ level, rIn, rOut, rCenter });
  }
  return bands;
}

/**
 * Analytic shell radii from node counts/sizes, then nest with gap.
 * r = s·√(n / (4η)) · headroom, with s = maxSize + padding.
 */
export function estimateBands(
  levelStats: LevelStat[],
  options: LevelsOptions,
): LevelBand[] {
  const thickness = options.thickness ?? DEFAULT_THICKNESS;
  const gap = options.gap ?? DEFAULT_GAP;
  const auto = resolveAuto(options.auto);

  const byLevel = new Map(levelStats.map((s) => [s.level, s]));
  const maxLevel = levelStats.reduce((m, s) => Math.max(m, s.level), 0);
  const bands: LevelBand[] = [];

  for (let level = 0; level <= maxLevel; level++) {
    const stat = byLevel.get(level) ?? { level, count: 0, maxSize: 1 };
    const rCenter = estimateRadius(stat, auto, level);
    // Single centre node: collapse the band to a point so it stays at the origin
    const bandThickness =
      level === 0 && stat.count <= 1 && rCenter === 0 ? 0 : thickness;
    bands.push(bandFromCenter(level, rCenter, bandThickness));
  }

  return enforceNesting(bands, gap);
}

export function estimateRadius(
  stat: LevelStat,
  auto: Required<LevelsAutoOptions>,
  level: number,
): number {
  // Single node on the innermost level sits at the origin
  if (level === 0 && stat.count <= 1) return 0;
  if (stat.count <= 0) return auto.minRadius;

  const s = stat.maxSize + auto.padding;
  const eta = Math.max(auto.fill, 1e-6);
  const r = s * Math.sqrt(stat.count / (4 * eta)) * auto.headroom;
  return Math.max(r, auto.minRadius);
}

export function bandFromCenter(
  level: number,
  rCenter: number,
  thickness: number,
): LevelBand {
  if (thickness === 0) {
    return { level, rIn: rCenter, rOut: rCenter, rCenter };
  }
  const half = thickness / 2;
  return {
    level,
    rIn: Math.max(0, rCenter - half),
    rOut: rCenter + half,
    rCenter,
  };
}

/** Push outer bands so rIn(k) ≥ rOut(k-1) + gap. */
export function enforceNesting(bands: LevelBand[], gap: number): LevelBand[] {
  const out = bands.map((b) => ({ ...b }));
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1]!;
    const cur = out[i]!;
    const minIn = prev.rOut + gap;
    if (cur.rIn < minIn) {
      const shift = minIn - cur.rIn;
      cur.rIn += shift;
      cur.rOut += shift;
      cur.rCenter += shift;
    }
  }
  return out;
}

/**
 * Grow crowded levels' centres by growFactor, then re-nest.
 * Process inner → outer so outer pushes cascade correctly.
 */
export function growCrowdedBands(
  bands: LevelBand[],
  crowdedLevels: number[],
  growFactor: number,
  thickness: number,
  gap: number,
): LevelBand[] {
  const centers = bands.map((b) => b.rCenter);
  const crowded = new Set(crowdedLevels);
  for (let i = 0; i < centers.length; i++) {
    if (crowded.has(i)) {
      centers[i] = Math.max(centers[i]! * growFactor, 1e-6);
    }
  }
  const grown = centers.map((r, level) => bandFromCenter(level, r, thickness));
  return enforceNesting(grown, gap);
}

export function getBandForLevel(bands: LevelBand[], level: number): LevelBand {
  const clamped = Math.max(0, Math.min(level, bands.length - 1));
  return bands[clamped] ?? bands[0]!;
}

/** Hard-clamp a point's radius into [rIn, rOut]. */
export function clampToBand(
  x: number,
  y: number,
  z: number,
  band: LevelBand,
): { x: number; y: number; z: number } {
  const r = Math.hypot(x, y, z);
  if (band.rIn === band.rOut) {
    if (r < 1e-8) {
      return { x: band.rCenter, y: 0, z: 0 };
    }
    const s = band.rCenter / r;
    return { x: x * s, y: y * s, z: z * s };
  }
  if (r < 1e-8) {
    return { x: band.rIn, y: 0, z: 0 };
  }
  if (r < band.rIn) {
    const s = band.rIn / r;
    return { x: x * s, y: y * s, z: z * s };
  }
  if (r > band.rOut) {
    const s = band.rOut / r;
    return { x: x * s, y: y * s, z: z * s };
  }
  return { x, y, z };
}

export function bandsOverlap(bands: LevelBand[], gap = 0): boolean {
  for (let i = 1; i < bands.length; i++) {
    const prev = bands[i - 1]!;
    const cur = bands[i]!;
    if (cur.rIn < prev.rOut + gap - 1e-6) return true;
  }
  return false;
}

/** Minimum pairwise Euclidean distance among positions (Infinity if < 2 nodes). */
export function minPairDistance(
  positions: Array<{ x: number; y: number; z: number }>,
): number {
  if (positions.length < 2) return Number.POSITIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < positions.length; i++) {
    const a = positions[i]!;
    for (let j = i + 1; j < positions.length; j++) {
      const b = positions[j]!;
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (d < min) min = d;
    }
  }
  return min;
}
