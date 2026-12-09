import {
  forceCenter,
  forceLink,
  forceManyBody,
  forceSimulation,
} from 'd3-force-3d';
import type {
  LevelBand,
  LevelStat,
  LevelsOptions,
  LayoutLink,
  LayoutNode,
  Vec3,
} from '../types';
import {
  clampToBand,
  computeBands,
  estimateBands,
  getBandForLevel,
  growCrowdedBands,
  minPairDistance,
  resolveAuto,
} from './levels';
import { createRng } from './prng';

export interface LayoutInputNode {
  id: string;
  level?: number;
  /** Node sphere radius; used for auto shell sizing. */
  size?: number;
}

export interface LayoutInputLink {
  source: string;
  target: string;
}

export interface RunLayoutOptions {
  nodes: LayoutInputNode[];
  links: LayoutInputLink[];
  /** Existing positions to preserve / pin. */
  positions?: Map<string, Vec3>;
  /** Ids that must stay fixed (pinned). */
  pinnedIds?: Set<string>;
  ticks?: number;
  seed?: number;
  levels?: LevelsOptions;
  /**
   * When set, use these bands as-is (no estimate, no grow).
   * Used by addNodes so existing shells stay fixed.
   */
  fixedBands?: LevelBand[];
}

export interface LayoutResult {
  positions: Map<string, Vec3>;
  bands: LevelBand[];
}

function readLevel(metaLevel: number | undefined): number {
  if (metaLevel === undefined || !Number.isFinite(metaLevel)) return 0;
  return Math.max(0, Math.min(3, Math.floor(metaLevel)));
}

function collectLevelStats(nodes: LayoutInputNode[], levelsEnabled: boolean): LevelStat[] {
  const map = new Map<number, LevelStat>();
  for (const n of nodes) {
    const level = levelsEnabled ? readLevel(n.level) : 0;
    const size = n.size ?? 1;
    const cur = map.get(level);
    if (!cur) {
      map.set(level, { level, count: 1, maxSize: size });
    } else {
      cur.count += 1;
      cur.maxSize = Math.max(cur.maxSize, size);
    }
  }
  return [...map.values()].sort((a, b) => a.level - b.level);
}

function resolveInitialBands(
  options: RunLayoutOptions,
  maxLevel: number,
  stats: LevelStat[],
): LevelBand[] {
  if (options.fixedBands && options.fixedBands.length > 0) {
    return options.fixedBands.map((b) => ({ ...b }));
  }
  const levels = options.levels ?? { enabled: true };
  if (levels.radii && levels.radii.length > 0) {
    return computeBands(maxLevel, levels);
  }
  return estimateBands(stats, levels);
}

export function runLayout(options: RunLayoutOptions): LayoutResult {
  const ticks = options.ticks ?? 300;
  const seed = options.seed ?? 1;
  const levelsEnabled = options.levels?.enabled === true;

  if (!levelsEnabled) {
    return simulateOnce(options, [], ticks, seed);
  }

  const maxLevel = Math.max(0, ...options.nodes.map((n) => readLevel(n.level)));
  const stats = collectLevelStats(options.nodes, true);
  const levels = options.levels ?? { enabled: true };
  const thickness = levels.thickness ?? 2;
  const gap = levels.gap ?? 3;
  const auto = resolveAuto(levels.auto);

  let bands = resolveInitialBands(options, maxLevel, stats);

  // Explicit radii or fixed bands: single pass, no grow loop
  const skipGrow =
    (options.fixedBands && options.fixedBands.length > 0) ||
    (levels.radii !== undefined && levels.radii.length > 0);

  if (skipGrow) {
    return simulateOnce(options, bands, ticks, seed);
  }

  // C: check-and-grow loop
  let result = simulateOnce(options, bands, ticks, seed);
  const sizeByLevel = new Map(stats.map((s) => [s.level, s.maxSize]));

  for (let iter = 0; iter < auto.maxIterations; iter++) {
    const crowded = findCrowdedLevels(
      result.positions,
      options.nodes,
      sizeByLevel,
      auto.padding,
    );
    if (crowded.length === 0) break;

    if (iter === auto.maxIterations - 1) {
      console.warn(
        `[kg-3d] levels still crowded after ${auto.maxIterations} layout iterations ` +
          `(levels: ${crowded.join(', ')}); keeping last result`,
      );
      break;
    }

    bands = growCrowdedBands(bands, crowded, auto.growFactor, thickness, gap);
    result = simulateOnce(options, bands, ticks, seed);
  }

  return result;
}

function findCrowdedLevels(
  positions: Map<string, Vec3>,
  nodes: LayoutInputNode[],
  sizeByLevel: Map<number, number>,
  padding: number,
): number[] {
  const byLevel = new Map<number, Vec3[]>();
  for (const n of nodes) {
    const level = readLevel(n.level);
    const pos = positions.get(n.id);
    if (!pos) continue;
    let list = byLevel.get(level);
    if (!list) {
      list = [];
      byLevel.set(level, list);
    }
    list.push(pos);
  }

  const crowded: number[] = [];
  for (const [level, pts] of byLevel) {
    if (pts.length < 2) continue;
    const maxSize = sizeByLevel.get(level) ?? 1;
    const s = maxSize + padding;
    const minDist = minPairDistance(pts);
    if (minDist < 2 * s - 1e-6) {
      crowded.push(level);
    }
  }
  return crowded.sort((a, b) => a - b);
}

function simulateOnce(
  options: RunLayoutOptions,
  bands: LevelBand[],
  ticks: number,
  seed: number,
): LayoutResult {
  const rng = createRng(seed);
  const levelsEnabled = bands.length > 0;

  const simNodes: LayoutNode[] = options.nodes.map((n) => {
    const prev = options.positions?.get(n.id);
    const level = levelsEnabled ? readLevel(n.level) : undefined;
    const band =
      levelsEnabled && level !== undefined ? getBandForLevel(bands, level) : null;

    let x: number;
    let y: number;
    let z: number;
    if (prev) {
      x = prev.x;
      y = prev.y;
      z = prev.z;
    } else if (band) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const r =
        band.rIn === band.rOut
          ? band.rCenter
          : band.rIn + rng() * (band.rOut - band.rIn);
      x = r * Math.sin(phi) * Math.cos(theta);
      y = r * Math.sin(phi) * Math.sin(theta);
      z = r * Math.cos(phi);
    } else {
      x = (rng() - 0.5) * 40;
      y = (rng() - 0.5) * 40;
      z = (rng() - 0.5) * 40;
    }

    const node: LayoutNode = { id: n.id, x, y, z, level };
    if (options.pinnedIds?.has(n.id) && prev) {
      node.fx = prev.x;
      node.fy = prev.y;
      node.fz = prev.z;
    }
    return node;
  });

  const nodeById = new Map(simNodes.map((n) => [n.id, n]));
  const simLinks: LayoutLink[] = options.links
    .filter((l) => nodeById.has(l.source) && nodeById.has(l.target))
    .map((l) => ({ source: l.source, target: l.target }));

  const linkForce = forceLink<LayoutNode, LayoutLink>(simLinks)
    .id((d) => d.id)
    .distance(levelsEnabled ? 18 : 24)
    .strength(0.4);

  const simulation = forceSimulation<LayoutNode, LayoutLink>(simNodes, 3)
    .numDimensions(3)
    .force('link', linkForce)
    .force('charge', forceManyBody<LayoutNode>().strength(levelsEnabled ? -40 : -80))
    .force('center', forceCenter(0, 0, 0).strength(0.05))
    .stop();

  const originalRandom = Math.random;
  Math.random = rng;

  try {
    for (let i = 0; i < ticks; i++) {
      if (levelsEnabled) {
        applyRadialPull(simNodes, bands);
      }
      simulation.tick();
      if (levelsEnabled) {
        for (const node of simNodes) {
          if (node.fx != null) continue;
          const level = node.level ?? 0;
          const band = getBandForLevel(bands, level);
          const clamped = clampToBand(node.x, node.y, node.z, band);
          node.x = clamped.x;
          node.y = clamped.y;
          node.z = clamped.z;
        }
      }
    }
  } finally {
    Math.random = originalRandom;
    simulation.stop();
  }

  const positions = new Map<string, Vec3>();
  for (const node of simNodes) {
    positions.set(node.id, { x: node.x, y: node.y, z: node.z });
  }

  return { positions, bands: bands.map((b) => ({ ...b })) };
}

function applyRadialPull(nodes: LayoutNode[], bands: LevelBand[]): void {
  const strength = 0.15;
  for (const node of nodes) {
    if (node.fx != null) continue;
    const band = getBandForLevel(bands, node.level ?? 0);
    const r = Math.hypot(node.x, node.y, node.z);
    if (r < 1e-8) {
      node.vx = (node.vx ?? 0) + band.rCenter * strength;
      continue;
    }
    const target = band.rCenter;
    const delta = (target - r) * strength;
    const s = delta / r;
    node.vx = (node.vx ?? 0) + node.x * s;
    node.vy = (node.vy ?? 0) + node.y * s;
    node.vz = (node.vz ?? 0) + node.z * s;
  }
}

export { readLevel, collectLevelStats };
