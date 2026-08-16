#!/usr/bin/env node
/**
 * shotset.mjs — deterministic capture of the candidate, in a fresh browser session.
 *
 * Separate process from baseline.mjs by design: a shared context leaks GPU buffer, font, and
 * layout state between candidate and reference, corrupting the diff in a way that reads as a real
 * result. Determinism controls (seeded RNG, frozen clock, animations disabled, fonts settled) are
 * what make two captures of an unchanged page byte-comparable — without them the diff reports
 * noise and every round looks like progress.
 *
 * Unlike baseline.mjs this is expected to run every round and overwrites freely.
 *
 * Requires: node >=18, playwright
 *   npm install -D playwright
 *
 * If the project's Playwright version doesn't match the provisioned browser build, point at
 * the existing binary instead of downloading another:
 *   --executable-path /path/to/chromium   (or GAUNTLET_BROWSER_EXECUTABLE=/path/to/chromium)
 *
 * Usage:
 *   node shotset.mjs --url http://localhost:3000 --out gauntlet/round-1
 *   node shotset.mjs --url <url> --out <dir> --selector "#hero" --selector "footer"
 *   node shotset.mjs --url <url> --out <dir> --state "click:#open-menu" --state "hover:.card"
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

import { parseArgs, loadPlaywright, launchOptions, stripPngMetadata, DETERMINISM_INIT, DETERMINISM_CSS } from './_capture.mjs';

const args = parseArgs(process.argv.slice(2));

if (!args.url || !args.out) {
  console.error('usage: shotset.mjs --url <url> --out <dir> [--width N] [--height N] [--full-page] [--selector S]... [--state "click:SEL"]... [--wait-ms N]');
  process.exit(64);
}

const outDir = path.resolve(args.out);
const width = Number(args.width ?? 1440);
const height = Number(args.height ?? 900);
const scale = Number(args['device-scale'] ?? 1);
const waitMs = Number(args['wait-ms'] ?? 500);
const selectors = args._selector ?? [];
const states = args._state ?? [];

const { chromium } = await loadPlaywright();

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch(launchOptions(args));
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: scale,
  reducedMotion: 'reduce',
  colorScheme: args['color-scheme'] ?? 'light',
});

await context.addInitScript(DETERMINISM_INIT);

const page = await context.newPage();
const captures = [];

async function shoot(name, selector) {
  const buf = selector
    ? await page.locator(selector).first().screenshot()
    : await page.screenshot({ fullPage: Boolean(args['full-page']) });
  const clean = stripPngMetadata(buf);
  const file = path.join(outDir, `${name}.png`);
  await writeFile(file, clean);
  captures.push({
    name,
    file: path.relative(outDir, file),
    selector: selector ?? null,
    bytes: clean.length,
    sha256: createHash('sha256').update(clean).digest('hex'),
  });
  console.error(`captured ${name} → ${file}`);
}

try {
  await page.goto(args.url, { waitUntil: 'networkidle', timeout: 60_000 });
  await page.addStyleTag({ content: DETERMINISM_CSS });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(waitMs);

  if (selectors.length > 0) {
    for (const sel of selectors) {
      await shoot(sel.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'sel', sel);
    }
  } else {
    await shoot('page', null);
  }

  // Interaction states, applied in order. Format: "action:selector" where action is click|hover|focus.
  for (const [i, spec] of states.entries()) {
    const sepAt = spec.indexOf(':');
    const action = spec.slice(0, sepAt);
    const selector = spec.slice(sepAt + 1);
    const target = page.locator(selector).first();

    if (action === 'click') await target.click();
    else if (action === 'hover') await target.hover();
    else if (action === 'focus') await target.focus();
    else {
      console.error(`unknown state action "${action}" (expected click|hover|focus)`);
      process.exit(64);
    }

    await page.waitForTimeout(waitMs);
    await shoot(`state_${i + 1}_${action}`, null);
  }
} finally {
  await context.close();
  await browser.close();
}

const manifest = {
  kind: 'shotset',
  url: args.url,
  capturedAt: new Date().toISOString(),
  viewport: { width, height, deviceScaleFactor: scale },
  fullPage: Boolean(args['full-page']),
  states,
  captures,
};

await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
