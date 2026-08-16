#!/usr/bin/env node
/**
 * imagediff.mjs — deterministic pixel delta between two capture sets.
 *
 * This runs BEFORE any LLM critic. A numeric delta is cheap, objective, and reproducible; a critic
 * is none of those. If the delta is already below the ε threshold, the round produced nothing and
 * there is no reason to spend a critic spawn on it.
 *
 * Emits the region grid as well as the scalar ratio, because "12% of pixels differ" doesn't tell a
 * builder anything, while "the difference is concentrated in the bottom-left quadrant" does.
 *
 * Requires: node >=18, pngjs
 *   npm install -D pngjs
 * Optional: pixelmatch (adds anti-aliasing detection; without it a built-in comparator is used and
 * the downgrade is recorded in `degradations` rather than silently ignored)
 *   npm install -D pixelmatch
 *
 * Usage:
 *   node imagediff.mjs --a gauntlet/baseline --b gauntlet/round-1 --out gauntlet/round-1/diff.json
 *   node imagediff.mjs --a <dir> --b <dir> --threshold 0.1 --write-diff-images
 */

import { readFile, writeFile, readdir, mkdir } from 'node:fs/promises';
import path from 'node:path';

import { parseArgs } from './_capture.mjs';

const args = parseArgs(process.argv.slice(2));

if (!args.a || !args.b) {
  console.error('usage: imagediff.mjs --a <dirA> --b <dirB> [--out <file.json>] [--threshold 0.1] [--grid 8] [--write-diff-images]');
  process.exit(64);
}

let PNG;
try {
  ({ PNG } = await import('pngjs'));
} catch {
  console.error('pngjs is not resolvable from this project.');
  console.error('  npm install -D pngjs');
  process.exit(69);
}

const degradations = [];
let pixelmatch = null;
try {
  pixelmatch = (await import('pixelmatch')).default;
} catch {
  degradations.push({
    gate: 'imagediff',
    missing: 'pixelmatch',
    effect: 'anti-aliasing-aware comparison unavailable; using built-in RGB distance comparator',
    install: 'npm install -D pixelmatch',
  });
}

const dirA = path.resolve(args.a);
const dirB = path.resolve(args.b);
const threshold = Number(args.threshold ?? 0.1);
const gridSize = Number(args.grid ?? 8);

const pngsIn = async (dir) => (await readdir(dir)).filter((f) => f.endsWith('.png')).sort();
const [filesA, filesB] = await Promise.all([pngsIn(dirA), pngsIn(dirB)]);
const shared = filesA.filter((f) => filesB.includes(f));

if (shared.length === 0) {
  console.error(`no capture names in common between ${dirA} and ${dirB}`);
  console.error(`  A: ${filesA.join(', ') || '(none)'}`);
  console.error(`  B: ${filesB.join(', ') || '(none)'}`);
  process.exit(65);
}

/** Built-in fallback: per-pixel RGB distance, normalized against the max possible distance. */
function builtinCompare(a, b, diff, width, height) {
  const maxDist = Math.sqrt(3 * 255 * 255);
  let changed = 0;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const dr = a[o] - b[o];
    const dg = a[o + 1] - b[o + 1];
    const db = a[o + 2] - b[o + 2];
    const da = a[o + 3] - b[o + 3];
    const dist = Math.sqrt(dr * dr + dg * dg + db * db) / maxDist;
    const differs = dist > threshold || Math.abs(da) > 8;
    if (differs) changed++;
    if (diff) {
      diff[o] = differs ? 255 : a[o];
      diff[o + 1] = differs ? 0 : a[o + 1];
      diff[o + 2] = differs ? 0 : a[o + 2];
      diff[o + 3] = differs ? 255 : 60;
    }
  }
  return changed;
}

/** Where the differences actually are, as a coarse grid of per-cell diff ratios. */
function regionGrid(a, b, width, height, cells) {
  const cellW = Math.ceil(width / cells);
  const cellH = Math.ceil(height / cells);
  const maxDist = Math.sqrt(3 * 255 * 255);
  const regions = [];

  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const x0 = cx * cellW;
      const y0 = cy * cellH;
      const x1 = Math.min(x0 + cellW, width);
      const y1 = Math.min(y0 + cellH, height);
      if (x0 >= x1 || y0 >= y1) continue;

      let changed = 0;
      let total = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const o = (y * width + x) * 4;
          const dr = a[o] - b[o];
          const dg = a[o + 1] - b[o + 1];
          const db = a[o + 2] - b[o + 2];
          if (Math.sqrt(dr * dr + dg * dg + db * db) / maxDist > threshold) changed++;
          total++;
        }
      }
      if (changed > 0) {
        regions.push({
          x: x0, y: y0, width: x1 - x0, height: y1 - y0,
          diffRatio: Number((changed / total).toFixed(4)),
        });
      }
    }
  }

  return regions.sort((p, q) => q.diffRatio - p.diffRatio).slice(0, 8);
}

const pairs = [];

for (const name of shared) {
  const [bufA, bufB] = await Promise.all([
    readFile(path.join(dirA, name)),
    readFile(path.join(dirB, name)),
  ]);
  const imgA = PNG.sync.read(bufA);
  const imgB = PNG.sync.read(bufB);

  if (imgA.width !== imgB.width || imgA.height !== imgB.height) {
    // A dimension mismatch is a finding, not an error: the candidate isn't rendering at the
    // reference's geometry, which is a bigger defect than anything a pixel diff would surface.
    pairs.push({
      name,
      comparable: false,
      reason: `dimension mismatch: ${imgA.width}x${imgA.height} vs ${imgB.width}x${imgB.height}`,
      diffRatio: 1,
      changedPixels: null,
      totalPixels: null,
      regions: [],
    });
    continue;
  }

  const { width, height } = imgA;
  const totalPixels = width * height;
  const wantDiffImage = Boolean(args['write-diff-images']);
  const diffPng = wantDiffImage ? new PNG({ width, height }) : null;

  const changedPixels = pixelmatch
    ? pixelmatch(imgA.data, imgB.data, diffPng ? diffPng.data : null, width, height, { threshold })
    : builtinCompare(imgA.data, imgB.data, diffPng ? diffPng.data : null, width, height);

  if (diffPng) {
    const diffDir = path.join(args.out ? path.dirname(path.resolve(args.out)) : dirB, 'diff');
    await mkdir(diffDir, { recursive: true });
    await writeFile(path.join(diffDir, name), PNG.sync.write(diffPng));
  }

  pairs.push({
    name,
    comparable: true,
    width,
    height,
    changedPixels,
    totalPixels,
    diffRatio: Number((changedPixels / totalPixels).toFixed(6)),
    regions: regionGrid(imgA.data, imgB.data, width, height, gridSize),
  });
}

const comparablePairs = pairs.filter((p) => p.comparable);
const result = {
  kind: 'imagediff',
  comparedAt: new Date().toISOString(),
  a: dirA,
  b: dirB,
  comparator: pixelmatch ? 'pixelmatch' : 'builtin',
  threshold,
  // The worst pair drives the gate: one badly wrong capture must not be averaged away by
  // several near-identical ones.
  diffRatio: Math.max(...pairs.map((p) => p.diffRatio)),
  meanDiffRatio: comparablePairs.length
    ? Number((comparablePairs.reduce((s, p) => s + p.diffRatio, 0) / comparablePairs.length).toFixed(6))
    : 1,
  unmatchedInA: filesA.filter((f) => !filesB.includes(f)),
  unmatchedInB: filesB.filter((f) => !filesA.includes(f)),
  degradations,
  pairs,
};

const json = JSON.stringify(result, null, 2);
if (args.out) {
  await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
  await writeFile(path.resolve(args.out), json);
}
console.log(json);
