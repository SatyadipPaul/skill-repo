# Harness

Script contracts, gate thresholds, and what to do when a dependency isn't there.

These are **templates to copy into the target project**, not a framework to depend on. They resolve
their dependencies from wherever they're run, so put them in the project you're evaluating rather
than invoking them across a path.

```bash
cp -r <skill>/gauntlet-loop/scripts <target-project>/scripts
npm install -D playwright pngjs pixelmatch     # only what your modality needs
```

| Script | Needs | Purpose |
|---|---|---|
| `_capture.mjs` | — | Shared helpers: arg parsing, determinism controls, PNG metadata stripping |
| `baseline.mjs` | playwright | Capture the bar, once, frozen |
| `shotset.mjs` | playwright | Capture the candidate, every round |
| `imagediff.mjs` | pngjs (+ pixelmatch, optional) | Numeric pixel delta |
| `profile.mjs` | playwright | Frame times, long tasks, shader stalls |
| `ledger.mjs` | — | Run state and termination invariants |

---

## Gate order

Cheapest and most objective first. A candidate that fails a gate never reaches a critic — the gate
failure *is* that round's defect.

```
1. build/compile    exit 0        cheap, unambiguous
2. tests            exit 0        cheap, unambiguous
3. lint / AST / schema  exit 0    cheap, unambiguous
4. capture + diff   JSON          moderate, still deterministic
5. blind critic     verdict       expensive, subjective — last resort
```

Gate 5 is the only step involving an LLM. Everything above it is reproducible and free of judgement,
which is what stops the loop from drifting on the critic's mood.

---

## `baseline.mjs`

Captures the quality bar once and **refuses to overwrite** an existing baseline without `--force`
(exit 3). That refusal enforces the frozen-bar rule: recapture the reference each round and the
target moves with the candidate, so the loop can never converge.

```bash
node scripts/baseline.mjs --url <reference-url> --out gauntlet/baseline \
  [--width 1440] [--height 900] [--device-scale 1] [--full-page] \
  [--selector "#hero"]... [--wait-ms 500] [--color-scheme dark] [--force]
```

Writes `<out>/<name>.png` per target plus `<out>/manifest.json` with a sha256 per capture. The
hashes are what let you prove later that the bar didn't move.

**Exit codes:** `0` captured · `3` baseline exists (frozen) · `64` usage · `69` playwright missing

## `shotset.mjs`

Same capture engine for the candidate; overwrites freely since it runs every round.

```bash
node scripts/shotset.mjs --url <candidate-url> --out gauntlet/round-N \
  [--selector "#hero"]... [--state "click:#open-menu"]... [--state "hover:.card"] \
  [--width 1440] [--height 900] [--full-page] [--wait-ms 500]
```

`--state` captures interaction states in order; actions are `click`, `hover`, `focus`. Each produces
`state_<n>_<action>.png`.

**Determinism controls, applied automatically** — seeded `Math.random`, frozen `Date`, animations and
transitions zeroed, `reducedMotion: reduce`, fonts awaited, PNG metadata stripped. Without these, two
captures of an unchanged page differ and the diff reports noise that reads as progress.

Verify determinism before trusting a run: capture the same URL twice into different directories and
confirm the manifest hashes match. If they don't, something on the page is still nondeterministic
(a live feed, an unseeded canvas, a lazy-loaded font) and must be stubbed before the loop can work.

## `imagediff.mjs`

```bash
node scripts/imagediff.mjs --a gauntlet/baseline --b gauntlet/round-N \
  [--out gauntlet/round-N/diff.json] [--threshold 0.1] [--grid 8] [--write-diff-images]
```

Compares captures sharing a filename across the two directories.

```json
{
  "comparator": "pixelmatch",
  "diffRatio": 0.499392,
  "meanDiffRatio": 0.499392,
  "degradations": [],
  "pairs": [{
    "name": "page.png", "comparable": true, "changedPixels": 239709, "totalPixels": 480000,
    "diffRatio": 0.499392,
    "regions": [{ "x": 0, "y": 0, "width": 100, "height": 75, "diffRatio": 1 }]
  }]
}
```

`diffRatio` is the **worst** pair, not the mean — one badly wrong capture must not be averaged away
by several near-identical ones. `meanDiffRatio` is reported alongside for trend analysis.

`regions` is the top-8 grid cells by difference density. Hand these to the builder along with the
defect: "37% of pixels differ" is not actionable, "the difference is concentrated in the top strip"
is.

A **dimension mismatch** is reported as a finding (`comparable: false`, `diffRatio: 1`), not an error.
The candidate not rendering at the reference's geometry is a larger defect than anything the pixel
comparison would have found.

## `profile.mjs`

```bash
node scripts/profile.mjs --url <url> [--duration 5000] [--interact "click:#start"]... \
  [--out gauntlet/round-N/perf.json]
```

```json
{
  "loadMs": 80,
  "frames": { "count": 152, "fps": 59.6, "p50": 16.7, "p95": 16.7, "p99": 16.8, "max": 33.4, "hitches": 0 },
  "longTasks": { "count": 0, "totalMs": 0, "worst": [] },
  "shaderStalls": { "compileCount": 6, "linkCount": 3, "totalMs": 0.2, "p95": 0.1, "max": 0.1 },
  "cumulativeLayoutShift": 0
}
```

Percentiles, never a mean: a mean hides exactly the hitches users notice. p50 16ms with p99 180ms is
a janky experience that a mean reports as fine. `hitches` counts frames over 50ms.

Shader compile and link are timed at the GL boundary by patching `compileShader`/`linkProgram`,
because a compile stall blocks the main thread and is invisible to frame timing until it's finished.
Instrumentation is installed before any page script runs, so the initial compile burst — usually the
worst stall in the session — is captured.

## `ledger.mjs`

No dependencies. The subcommand can appear before or after flags.

```bash
node scripts/ledger.mjs init   --max-rounds 5 --max-spawns 20 --epsilon 0.02 \
                               --epsilon-metric diffRatio [--wall-clock-ms 3600000] \
                               [--goal "..."] [--bar "..."] [--modality visual]

node scripts/ledger.mjs slots  --round N          # randomized slot assignment, recorded

node scripts/ledger.mjs record --round N --verdict slot_x --epsilon-value 0.31 \
                               --spawns 3 --tool-invocations 12 \
                               --gate build=pass --gate tests=pass \
                               --defect "one sentence" [--no-artifact-delta]

node scripts/ledger.mjs record --round N --confirmation --verdict slot_y --spawns 1

node scripts/ledger.mjs check                     # re-evaluate without recording
node scripts/ledger.mjs show
```

`record` appends **and** evaluates, so the exit code is the loop's control flow:

| Exit | Meaning | Do |
|---|---|---|
| `0` | CONTINUE | Next round |
| `10` | SUCCESS | Stop; report the winning artifact and round count |
| `20` | ESCALATE | Stop; hand back to the human operator with the unresolved defect |
| `64` | Usage error | Fix the invocation |

`candidateWon` is derived from `--verdict` against the recorded slot mapping, so the orchestrator
never has to reason about which slot was which — and the mapping is auditable afterwards.

Confirmation rounds are excluded from the round ceiling, and the ledger rejects a confirmation that
reused the previous round's slot order, since a same-order re-run tests nothing.

---

## ε thresholds by modality

`--epsilon-metric` names what the 2% is 2% *of*. Without it the breaker is meaningless.

| Modality | ε metric | Source | Typical ε |
|---|---|---|---|
| Visual | `diffRatio` | `imagediff.mjs` | 0.02 |
| Performance | `p95` frame time | `profile.mjs` | 0.02 (relative) |
| CLI | differing-line ratio | `diff` on normalized stdout | 0.02 |
| API | failing-assertion count | contract test run | 1 assertion |
| Prose | defect count | critic output | 1 defect |

`epsilonDelta` is computed as `previous − current`, so **positive means improvement**. The breaker
trips on two consecutive rounds with `|delta| < epsilon` — one flat round is common and often
precedes a breakthrough; two in a row means the loop is buying noise.

---

## Degradation paths

A missing dependency must never silently weaken a gate. Each script either records the downgrade or
exits loudly.

| Missing | Effect | Recorded as |
|---|---|---|
| `pixelmatch` | Built-in RGB-distance comparator; no anti-aliasing detection | `degradations[]` in the diff JSON |
| `pngjs` | Cannot decode PNGs at all | Exit 69 with an install line — no fallback |
| `playwright` | No browser capture | Exit 69; `playwright-core` is tried first |
| Browser build mismatch | Version skew against the provisioned binary | Pass `--executable-path` or set `GAUNTLET_BROWSER_EXECUTABLE` |

Carry `degradations` into the ledger via `--degradation`. A run with a non-empty degradations array
verified less than a clean run did, and should not be pooled with clean runs when comparing results.

The built-in comparator tracks pixelmatch closely (0.4998 vs 0.4994 on a half-page colour change) but
lacks anti-aliasing detection, so it over-reports on text and edges. Fine as a fallback, not
something to prefer.

---

## Non-visual modalities

The same gate structure, different capture:

**CLI** — run both binaries over a fixed input corpus, capture stdout/stderr/exit code, normalize
(strip timestamps, paths, PIDs; sort unordered output), then `diff`. ε = differing-line ratio.

**API** — replay a fixed request set against both, compare status, headers, and body schema. When the
reference is a *spec* rather than a live service, the gate is validation, not comparison — use the
conformance critic prompt in `orchestration.md`.

**Prose** — render both to plain text, strip formatting, structural-diff for section coverage, then
blind critic. ε = defect count.

All three still run the deterministic gates first, still write to `slot_x`/`slot_y`, and still record
through the ledger. Only the capture step changes.
