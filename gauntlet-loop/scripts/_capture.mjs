/**
 * _capture.mjs — shared helpers for the gauntlet harness scripts.
 *
 * Kept deliberately dependency-free. Only baseline.mjs, shotset.mjs, and profile.mjs need
 * Playwright; imagediff.mjs and ledger.mjs import from here without pulling a browser in.
 */

/**
 * Minimal `--key value` / `--flag` parser.
 * Repeated keys are also collected as an array under `_key`, so `--selector a --selector b`
 * yields both `selector: 'b'` and `_selector: ['a', 'b']`.
 */
export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith('--')) {
      out._.push(tok);
      continue;
    }
    const key = tok.slice(2);
    const next = argv[i + 1];
    const value = next !== undefined && !next.startsWith('--') ? (i++, next) : true;
    out[key] = value;
    const bucket = `_${key}`;
    (out[bucket] ??= []).push(value);
  }
  return out;
}

/**
 * Resolve Playwright from the target project. Never triggers a browser download — if browsers
 * are provisioned out of band (PLAYWRIGHT_BROWSERS_PATH), that is what gets used.
 */
export async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      return await import('playwright-core');
    } catch {
      console.error('playwright is not resolvable from this project.');
      console.error('  npm install -D playwright');
      console.error('If browsers are already provisioned, set PLAYWRIGHT_BROWSERS_PATH and install');
      console.error('playwright-core instead:  npm install -D playwright-core');
      process.exit(69);
    }
  }
}

/**
 * Launch options for chromium.launch().
 *
 * Set `--executable-path` (or GAUNTLET_BROWSER_EXECUTABLE) when the project's Playwright version
 * doesn't match the provisioned browser build, or when browsers are supplied out of band. That
 * mismatch is common in sandboxes and CI images, and pointing at the existing binary is the fix —
 * downloading a second browser is not.
 */
export function launchOptions(args = {}) {
  const executablePath = args['executable-path'] ?? process.env.GAUNTLET_BROWSER_EXECUTABLE;
  return {
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  };
}

/**
 * Runs before any page script. Freezes the two largest sources of capture nondeterminism:
 * unseeded RNG and wall-clock time. Without this, two captures of an unchanged page differ and
 * the diff measures noise rather than the candidate.
 */
export const DETERMINISM_INIT = () => {
  let seed = 0x2545f491;
  Math.random = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return ((seed >>> 0) % 1e6) / 1e6;
  };

  const FROZEN = 1735689600000; // 2025-01-01T00:00:00Z
  const RealDate = Date;
  // eslint-disable-next-line no-global-assign
  Date = class extends RealDate {
    constructor(...a) { return a.length === 0 ? new RealDate(FROZEN) : new RealDate(...a); }
    static now() { return FROZEN; }
  };
  Date.UTC = RealDate.UTC;
  Date.parse = RealDate.parse;
};

/**
 * Injected after load. Kills animation, transition, and caret motion so a capture taken at t=500ms
 * matches one taken at t=2000ms.
 */
export const DETERMINISM_CSS = `
  *, *::before, *::after {
    animation-duration: 0s !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0s !important;
    transition-delay: 0s !important;
    scroll-behavior: auto !important;
    caret-color: transparent !important;
  }
  video, marquee { visibility: hidden !important; }
`;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Ancillary chunks that can carry authorship, tooling, or timestamps. */
const METADATA_CHUNKS = new Set(['tEXt', 'zTXt', 'iTXt', 'tIME', 'eXIf']);

/**
 * Strip identifying metadata from a PNG buffer.
 *
 * This enforces the blind protocol in code rather than by convention. A capture carrying
 * `Software: candidate-renderer` in a tEXt chunk tells the critic which slot is which, and it will
 * then produce a confident, well-argued verdict that is entirely an artifact of that leak.
 */
export function stripPngMetadata(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return buf;

  const kept = [PNG_SIGNATURE];
  let offset = 8;

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const end = offset + 12 + length;
    if (end > buf.length) break; // truncated; keep what we have
    if (!METADATA_CHUNKS.has(type)) kept.push(buf.subarray(offset, end));
    offset = end;
    if (type === 'IEND') break;
  }

  return Buffer.concat(kept);
}

/** Percentile over an unsorted numeric array. Returns null for an empty input. */
export function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(3));
}
