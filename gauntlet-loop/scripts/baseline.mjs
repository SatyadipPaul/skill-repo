#!/usr/bin/env node
/**
 * baseline.mjs — capture the quality bar, once, in a fresh browser session.
 *
 * The baseline is FROZEN for the run. Recapturing it each round makes the target move with the
 * candidate and the loop can never converge, so this script refuses to overwrite an existing
 * baseline unless you pass --force. That refusal is the point; do not routinely --force past it.
 *
 * Runs as its own process on purpose: sharing a browser context with the candidate capture leaks
 * GPU buffer, font, and layout state between the two, which corrupts the diff in a way that looks
 * like a genuine result.
 *
 * Requires: node >=18, playwright (resolved from the target project)
 *   npm install -D playwright
 *
 * If the project's Playwright version doesn't match the provisioned browser build, point at
 * the existing binary instead of downloading another:
 *   --executable-path /path/to/chromium   (or GAUNTLET_BROWSER_EXECUTABLE=/path/to/chromium)
 *
 * Usage:
 *   node baseline.mjs --url https://example.com --out gauntlet/baseline
 *   node baseline.mjs --url <url> --out <dir> --width 1440 --height 900 --full-page
 *   node baseline.mjs --url <url> --out <dir> --selector "#hero" --selector "footer"
 */

import { mkdir, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

import { parseArgs, loadPlaywright, launchOptions, stripPngMetadata, DETERMINISM_INIT, DETERMINISM_CSS } from './_capture.mjs';

const args = parseArgs(process.argv.slice(2));

if (!args.url || !args.out) {
  console.error('usage: baseline.mjs --url <url> --out <dir> [--width N] [--height N] [--full-page] [--selector S]... [--wait-ms N] [--force]');
  process.exit(64);
}

const outDir = path.resolve(args.out);
const width = Number(args.width ?? 1440);
const height = Number(args.height ?? 900);
const scale = Number(args['device-scale'] ?? 1);
const waitMs = Number(args['wait-ms'] ?? 500);
const selectors = args._selector ?? [];

if (existsSync(outDir) && !args.force) {
  const existing = (await readdir(outDir)).filter((f) => f.endsWith('.png'));
  if (existing.length > 0) {
    console.error(`baseline already exists at ${outDir} (${existing.length} captures).`);
    console.error('The baseline is frozen for the run — a moving bar prevents convergence.');
    console.error('Pass --force only if you are deliberately restarting the run with a new bar.');
    process.exit(3);
  }
}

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

try {
  await page.goto(args.url, { waitUntil: 'networkidle', timeout: 60_000 });
  await page.addStyleTag({ content: DETERMINISM_CSS });
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(waitMs);

  const targets = selectors.length > 0
    ? selectors.map((s) => ({ name: s.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'sel', selector: s }))
    : [{ name: 'page', selector: null }];

  for (const target of targets) {
    const buf = target.selector
      ? await page.locator(target.selector).first().screenshot()
      : await page.screenshot({ fullPage: Boolean(args['full-page']) });

    const clean = stripPngMetadata(buf);
    const file = path.join(outDir, `${target.name}.png`);
    await writeFile(file, clean);

    captures.push({
      name: target.name,
      file: path.relative(outDir, file),
      selector: target.selector,
      bytes: clean.length,
      sha256: createHash('sha256').update(clean).digest('hex'),
    });
    console.error(`captured ${target.name} → ${file}`);
  }
} finally {
  await context.close();
  await browser.close();
}

const manifest = {
  kind: 'baseline',
  url: args.url,
  capturedAt: new Date().toISOString(),
  viewport: { width, height, deviceScaleFactor: scale },
  fullPage: Boolean(args['full-page']),
  frozen: true,
  captures,
};

await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
