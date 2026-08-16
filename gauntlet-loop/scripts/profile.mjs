#!/usr/bin/env node
/**
 * profile.mjs — physical telemetry, so performance claims are measured rather than described.
 *
 * "Feels smooth" is not a gate. p95 frame time is. This collects frame deltas, long tasks, layout
 * shifts, and WebGL shader compile/link stalls, and reports percentiles a builder can be held to.
 *
 * Percentiles rather than a mean on purpose: a mean hides exactly the hitches users notice. A p50
 * of 16ms with a p99 of 180ms is a janky experience that a mean would report as fine.
 *
 * Requires: node >=18, playwright
 *   npm install -D playwright
 *
 * If the project's Playwright version doesn't match the provisioned browser build, point at
 * the existing binary instead of downloading another:
 *   --executable-path /path/to/chromium   (or GAUNTLET_BROWSER_EXECUTABLE=/path/to/chromium)
 *
 * Usage:
 *   node profile.mjs --url http://localhost:3000 --out gauntlet/round-1/perf.json
 *   node profile.mjs --url <url> --duration 10000 --interact "click:#start"
 */

import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

import { parseArgs, loadPlaywright, launchOptions, percentile } from './_capture.mjs';

const args = parseArgs(process.argv.slice(2));

if (!args.url) {
  console.error('usage: profile.mjs --url <url> [--duration MS] [--width N] [--height N] [--interact "click:SEL"]... [--out <file.json>]');
  process.exit(64);
}

const duration = Number(args.duration ?? 5000);
const width = Number(args.width ?? 1440);
const height = Number(args.height ?? 900);
const interactions = args._interact ?? [];

const { chromium } = await loadPlaywright();

const browser = await chromium.launch(launchOptions(args));
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: Number(args['device-scale'] ?? 1),
});

// Instrumentation must be installed before any page script runs, or early frames and the initial
// shader compile burst — usually the worst stalls in the whole session — are missed.
await context.addInitScript(() => {
  const telemetry = {
    frames: [],
    longTasks: [],
    layoutShifts: [],
    shaderCompiles: [],
    programLinks: [],
  };
  window.__gauntletTelemetry = telemetry;

  let last = performance.now();
  const tick = (now) => {
    telemetry.frames.push(Number((now - last).toFixed(3)));
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        telemetry.longTasks.push({ startTime: Number(e.startTime.toFixed(1)), duration: Number(e.duration.toFixed(1)) });
      }
    }).observe({ entryTypes: ['longtask'] });
  } catch { /* longtask unsupported */ }

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) telemetry.layoutShifts.push(Number(e.value.toFixed(5)));
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch { /* layout-shift unsupported */ }

  // Shader compilation stalls the main thread and is invisible to frame timing until it's over,
  // so it gets measured directly at the GL boundary.
  for (const ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!ctor) continue;
    const proto = ctor.prototype;

    const origCompile = proto.compileShader;
    proto.compileShader = function (shader) {
      const t0 = performance.now();
      const r = origCompile.call(this, shader);
      telemetry.shaderCompiles.push(Number((performance.now() - t0).toFixed(3)));
      return r;
    };

    const origLink = proto.linkProgram;
    proto.linkProgram = function (program) {
      const t0 = performance.now();
      const r = origLink.call(this, program);
      telemetry.programLinks.push(Number((performance.now() - t0).toFixed(3)));
      return r;
    };
  }
});

const page = await context.newPage();
let telemetry;

try {
  const navStart = Date.now();
  await page.goto(args.url, { waitUntil: 'load', timeout: 60_000 });
  const loadMs = Date.now() - navStart;

  for (const spec of interactions) {
    const sepAt = spec.indexOf(':');
    const action = spec.slice(0, sepAt);
    const selector = spec.slice(sepAt + 1);
    const target = page.locator(selector).first();
    if (action === 'click') await target.click();
    else if (action === 'hover') await target.hover();
    else if (action === 'scroll') await target.scrollIntoViewIfNeeded();
    else {
      console.error(`unknown interact action "${action}" (expected click|hover|scroll)`);
      process.exit(64);
    }
  }

  await page.waitForTimeout(duration);
  telemetry = await page.evaluate(() => window.__gauntletTelemetry);
  telemetry.loadMs = loadMs;
} finally {
  await context.close();
  await browser.close();
}

// Drop the first frame: its delta spans instrumentation setup, not rendering work.
const frames = telemetry.frames.slice(1);
const stalls = [...telemetry.shaderCompiles, ...telemetry.programLinks];

const result = {
  kind: 'profile',
  url: args.url,
  profiledAt: new Date().toISOString(),
  durationMs: duration,
  loadMs: telemetry.loadMs,
  viewport: { width, height },
  frames: {
    count: frames.length,
    fps: frames.length ? Number((1000 / (frames.reduce((s, f) => s + f, 0) / frames.length)).toFixed(1)) : null,
    p50: percentile(frames, 50),
    p95: percentile(frames, 95),
    p99: percentile(frames, 99),
    max: frames.length ? Math.max(...frames) : null,
    // Frames over 50ms are the ones a user perceives as a hitch.
    hitches: frames.filter((f) => f > 50).length,
  },
  longTasks: {
    count: telemetry.longTasks.length,
    totalMs: Number(telemetry.longTasks.reduce((s, t) => s + t.duration, 0).toFixed(1)),
    worst: telemetry.longTasks.slice().sort((a, b) => b.duration - a.duration).slice(0, 5),
  },
  shaderStalls: {
    compileCount: telemetry.shaderCompiles.length,
    linkCount: telemetry.programLinks.length,
    totalMs: Number(stalls.reduce((s, v) => s + v, 0).toFixed(3)),
    p95: percentile(stalls, 95),
    max: stalls.length ? Math.max(...stalls) : null,
  },
  cumulativeLayoutShift: Number(telemetry.layoutShifts.reduce((s, v) => s + v, 0).toFixed(5)),
};

const json = JSON.stringify(result, null, 2);
if (args.out) {
  await mkdir(path.dirname(path.resolve(args.out)), { recursive: true });
  await writeFile(path.resolve(args.out), json);
}
console.log(json);
