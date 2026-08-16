# Bar Calibration

How to turn a vague goal into a bar that can actually fail the candidate.

---

## The repair table

Never reject a vague bar without offering the concrete version. The user isn't being lazy — they're
describing a feeling, and your job is to find the artifact that produces it.

| What they said | Why it fails | Repaired bar |
|---|---|---|
| "Make it AAA quality" | Not Named — no artifact to point at | "Match the material response and shadow softness of the opening scene of *<specific named title>*, captured as 6 stills at fixed camera positions" |
| "Make the landing page beautiful" | Not Named | "Beat Linear's marketing homepage at 1440×900 on visual hierarchy, captured via `baseline.mjs`" |
| "Write an award-winning essay" | Not Named, not Comparable | "Match the argument density and paragraph-level structure of <named published piece>, compared paragraph-to-paragraph" |
| "Make the API clean" | Not Named | "Conform to Stripe's REST resource-naming and error-envelope conventions, validated against a fixed request corpus" |
| "Make it fast" | Not Named, no metric | "p95 frame time ≤ the p95 measured from <named reference build> on the same scene and hardware" |
| "Make it feel like Apple" | Not Named | "Match the easing curves and spring settling of the iOS 17 sheet presentation, compared as frame sets at 60fps" |
| "Better than what we have now" | Named and fetchable, but the bar moves as you improve | Freeze it: snapshot current `main` to `gauntlet/baseline/` and compare against the *frozen* copy |

That last row is a common and subtle trap. "Beat the current version" sounds concrete, but if the
baseline is recaptured each round the target moves with the candidate and the loop can never
converge. Capture the baseline **once**, at calibration, and treat it as immutable for the run.

---

## Proposal patterns by domain

When the user hasn't named a bar, propose from here. Always give three, always say how each gets
fetched.

### Web UI / marketing
- **A:** A named product's specific page (Linear, Stripe, Vercel, Figma), captured at fixed viewport
- **B:** A design-system reference implementation (Material 3 demo, Apple HIG sample)
- **C:** A deterministic spec — WCAG AA contrast ratios, a Lighthouse score threshold, CLS/LCP budgets

C is often the best option and the one people skip. A numeric spec can't drift and needs no critic.

### 3D / WebGL / rendering
- **A:** A named demo or title's specific scene, captured as a fixed camera-position still set
- **B:** A reference renderer's output for the same scene file (Blender Cycles at N samples)
- **C:** Radiometric ground truth — measured diffuse luminance, a furnace test, white-furnace energy
  conservation within a tolerance

Prefer C where it exists. "The lighting looks flat" is a critic's opinion; "measured diffuse luminance
L is 0.31 against a reference 0.72" is a defect a builder can act on. Ask for the number before you
ask for the adjective.

### CLI tools
- **A:** A named tool's actual stdout on a fixed input corpus (`rg`, `fd`, `jq`)
- **B:** POSIX/GNU conventions for flags, exit codes, and stderr behaviour
- **C:** A golden-file test suite — fixed inputs, expected outputs, byte-exact

### HTTP APIs
- **A:** A named public API's response shape for equivalent resources
- **B:** An OpenAPI spec the candidate must validate against
- **C:** A contract-test suite — fixed request set, asserted status codes, headers, and schemas

### Prose / documentation
- **A:** A specific published document (a named RFC, a particular vendor's docs page)
- **B:** A style guide with checkable rules (Google developer docs style guide)
- **C:** Structural metrics — section coverage against a required outline, reading level bands,
  example-to-prose ratio

### Performance
- **A:** A named competing implementation, profiled on identical hardware and input
- **B:** A published benchmark result with its methodology
- **C:** An absolute budget — p95 < 16.7ms, cold start < 200ms, bundle < 150KB gzipped

---

## Fetchability probes

Run these **during calibration**, before accepting the bar. A bar that turns out to be unfetchable on
round 3 wastes the whole run.

| Bar type | Probe | Passes if |
|---|---|---|
| Public URL | `curl -sI <url>` or a `baseline.mjs` dry run | 200, and content renders without auth |
| Repository | Clone or fetch a specific file at a **pinned commit** | Content retrieved; pin recorded in `GAUNTLET.md` |
| Installable binary | Run it with `--version` on the fixed corpus | Executes and produces stable output |
| Published spec | Fetch and confirm the specific rules are machine-checkable | Rules map to assertions, not vibes |
| Local artifact | Snapshot to `gauntlet/baseline/`, then checksum it | Checksum stable across two reads |

**Pin everything.** A live URL that redesigns mid-run, or a repo's `main` that moves, silently changes
the bar underneath the loop. Record commit SHAs, capture timestamps, and version strings in
`GAUNTLET.md`.

**Reject non-deterministic references.** A dashboard showing live data, a page with a randomized hero
image, or an API returning current timestamps produces a different baseline on every capture. The
diff then measures the reference's noise, not the candidate's progress. Either freeze it (capture
once, reuse) or pick a different bar.

---

## The comparable-modality matrix

Both sides of a comparison must reduce to the same representation before a critic sees them.

| Candidate is… | Reference is… | Comparable? | Fix |
|---|---|---|---|
| Rendered canvas | Rendered canvas | ✅ | — |
| Source code | Rendered video | ❌ | Render the candidate; capture the video as frames at matched timestamps |
| Static page | Interactive app | ❌ | Capture the reference at a defined interaction state; compare state-to-state |
| CLI stdout | CLI stdout | ✅ | Normalize timestamps, paths, and ordering first |
| JSON response | OpenAPI spec | ⚠️ | Validate rather than diff — spec is a rule set, not an instance |
| Prose | Numeric score | ❌ | Pick one modality; scores and prose aren't comparable |
| 60fps animation | Single still | ❌ | Capture a frame set from both at matched timestamps |

The ⚠️ row generalizes: when the reference is a *specification* rather than an *instance*, the gate is
validation (does the candidate conform?) not comparison (which is better?). Those need different
critic prompts — see `orchestration.md`.

### Normalization before diffing

Text modalities need normalization or the diff drowns in noise that has nothing to do with quality:

- Strip timestamps, absolute paths, PIDs, and hostnames
- Sort unordered collections
- Normalize whitespace and line endings
- Redact anything environment-specific

Visual modalities need the determinism controls that `shotset.mjs` applies: fixed viewport, disabled
animations, seeded RNG, frozen clock, and fonts loaded before capture.

---

## Calibration output

Calibration is done when you can fill in every one of these. If any line still contains an adjective,
you are not done.

```
Goal:        <concrete, one sentence>
Bar:         <named artifact + version/commit/timestamp pin>
Fetch:       <exact command>
Modality:    <one of: visual | cli | api | prose | telemetry>
ε metric:    <named number, e.g. "pixel diff ratio">
Rounds:      <N ≤ 5>
Spawns:      <N>
Out of scope:<explicit list>
```
