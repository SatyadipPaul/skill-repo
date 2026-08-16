---
name: gauntlet-loop
argument-hint: "[goal]"
description: >
  Runs an adversarial builder/critic loop that iterates an artifact until a blind judge picks it over a
  named, fetchable benchmark. Use this skill when the user wants output driven to match or beat a
  specific real-world reference rather than merely "finished" — and when the quality bar is currently
  vague and needs to be pinned down before any building starts. Trigger on: "gauntlet loop",
  "/gauntlet-loop", "iterate until it beats", "make it as good as", "match the quality of", "compare
  against a benchmark", "builder critic loop", "adversarial iteration", "blind A/B my output", "keep
  refining until it wins", "benchmark my implementation against", "loop until it's indistinguishable
  from", or any request to autonomously improve something against a concrete external standard. Also
  use when an existing autonomous loop is drifting — moving goalposts, self-congratulatory critique,
  or unbounded token burn — since this skill's calibration gate and termination invariants are the fix.
---

# Gauntlet Loop

An autonomous loop that improves an artifact until a **blind critic with no memory of building it**
prefers it over a **named, fetchable reference**.

Three failure modes kill naive self-improvement loops. This skill exists to close each one:

| Failure mode | What it looks like | Closed by |
|---|---|---|
| **Vague objective** | "make it AAA quality" — nothing can ever fail | `CALIBRATE` gate: no build starts without a named, fetchable, comparable bar |
| **Confirmation bias** | The critic saw the build happen and grades on effort | Fresh-spawn critic, unlabeled slots, randomized positions |
| **Moving goalpost / runaway burn** | Loop finds new nits forever | Hard ceilings, ε circuit breaker, single-defect backpropagation |

If you skip the calibration gate, you do not have a gauntlet loop. You have an expensive
random walk.

---

## The state machine

```
                    ┌─────────────┐
                    │  CALIBRATE  │ ◄── user goal
                    └──────┬──────┘
                bar accepted│  (else: re-propose, never proceed)
                    ┌──────▼──────┐
                    │  CONTRACT   │ writes GAUNTLET.md
                    └──────┬──────┘
                    ┌──────▼──────┐
                    │ DECOMPOSE   │ writes ARCHITECTURE.md
                    └──────┬──────┘
                           │
              ┌────────────▼────────────┐
              │         BUILD           │ builder sub-agent(s), isolated
              └────────────┬────────────┘
                           │ artifact produced
              ┌────────────▼────────────┐
              │        VERIFY           │ deterministic gates + capture
              └────────────┬────────────┘
                  passed   │   failed ──────────┐
              ┌────────────▼────────────┐       │
              │      ADJUDICATE         │       │ gate failure IS the defect
              │  fresh critic, blind    │       │ (no critic spawned)
              └────────────┬────────────┘       │
                  candidate│lost                │
              ┌────────────▼────────────┐       │
              │       REMEDIATE         │ ◄─────┘
              │  route ONE defect back  │
              └────────────┬────────────┘
                           │ round++
                           └──► back to BUILD
                                (unless an invariant trips)

  candidate wins ──► CONFIRM (swapped slots) ──► win again? ──► TERMINATE: success
                                                  lost? ──► REMEDIATE (it was position bias)
```

Every transition is checked against `gauntlet/ledger.json`. The ledger, not your memory of the
conversation, is the source of truth for round count, spend, and last-round metrics.

---

## State 1 — CALIBRATE

**Hard rule: generate nothing until the bar is accepted.** Not a draft, not a scaffold, not "just to
have something to compare." A build that precedes the bar anchors every later judgement to itself.

### The three-filter test

A proposed quality bar must pass all three. One failure means reject and re-propose.

| Filter | Accepts | Rejects |
|---|---|---|
| **Named** | A concrete, real-world artifact, repository, published work, or written spec — something a stranger could go look at | Adjectives and vibes: "clean", "beautiful", "AAA-quality", "professional", "award-winning", "modern" |
| **Fetchable** | Something you can retrieve, screenshot, execute, profile, or scrape with the tools you actually have in this environment | Dead links, private/proprietary APIs with no mock, paywalled assets, non-deterministic live feeds that change between rounds |
| **Comparable** | Shares an evaluation modality with the candidate: image↔image, stdout↔stdout, JSON↔JSON, AST↔AST | Asymmetric pairs: raw source vs. rendered video, a static screenshot vs. an interactive session, prose vs. a numeric score |

The **Comparable** filter is the one people skip, and it is the one that silently destroys runs. If
the reference is a video and the candidate is a canvas, you do not have a comparison until you have
captured both as frame sets at matched timestamps. Fix the modality mismatch during calibration or
the critic will invent a basis for judgement, and it will invent a different one each round.

### Propose, then confirm

Analyze the goal and propose **2–3 named candidates** via `AskUserQuestion` — plus budget bounds in
the same call, so calibration is one exchange rather than a volley. See
`references/bar-calibration.md` for per-domain proposal patterns and the rejection→repair rewrites.

Structure the options as:

- **A** — the gold-standard reference (the obvious best-in-class example)
- **B** — a high-performing alternative with different tradeoffs
- **C** — a strict deterministic spec or numeric benchmark (often the most useful: it can't drift)

For each option state *how it will be fetched*, not just what it is. "Stripe's checkout page" is a
name; "Stripe's checkout page, captured at 1440×900 via `scripts/baseline.mjs`" is a bar.

If the user supplies their own bar, run it through the three filters anyway and say plainly which
filter it fails. Reject with a repair, never a bare refusal: offer the nearest passing version.

---

## State 2 — CONTRACT

Write `GAUNTLET.md` to the target project root. This is the run's inspectable contract; re-read it at
the top of each round instead of trusting conversation memory.

```markdown
# Gauntlet Contract

**Goal:** <one sentence, concrete>
**Quality bar:** <named reference>
**Fetch method:** <exact command or URL + capture params>
**Modality:** visual | cli | api | prose | telemetry
**ε metric:** <the number that must move ≥2% for a round to count>

## Verification gates (in order, cheapest first)
1. <build/compile command>      → must exit 0
2. <test command>               → must exit 0
3. <lint/AST/schema check>      → must exit 0
4. <capture + diff command>     → emits JSON

## Budget
- Max rounds per subtask: 5
- Max sub-agent spawns: <N>
- Wall-clock ceiling: <duration>

## Termination invariants
- Candidate wins two blind adjudications with swapped slot order → SUCCESS
- Round ceiling reached → ESCALATE
- ε < 2% for two consecutive rounds → ESCALATE (diminishing returns)
- No artifact delta in a round → ESCALATE (no-op builder)
- Budget ceiling reached → ESCALATE

## Out of scope
<things the loop must not touch — files, subsystems, behaviours>
```

The **Out of scope** section is load-bearing. It's what stops a loop chartered to improve lighting
from rewriting the asset pipeline on round 4.

---

## State 3 — DECOMPOSE

Write `ARCHITECTURE.md` **before any code is written**: API schemas, shared state types, and explicit
file ownership per module. Parallel builders that agree on nothing produce three incompatible halves
of a two-part interface.

Then classify each module for concurrency:

**Fan out in parallel** when modules have disjoint file ownership and communicate only through the
schemas fixed in `ARCHITECTURE.md`.

**Serialize to a single owner** when modules share mutable global state. In rendering work this is
almost always lighting, tonemapping, exposure, and atmospheric shaders — they read and write the same
frame state, so two agents "improving" them in parallel produce changes that are individually correct
and jointly wrong. Same rule for shared schema files, migrations, and lockfiles.

Full decision rule and the `ARCHITECTURE.md` template: `references/orchestration.md`.

---

## State 4 — BUILD

Spawn a builder via the `Agent` tool with:

- The task spec and its slice of `ARCHITECTURE.md`
- Explicit file ownership — the paths it may write
- The instruction to run local tests and produce build artifacts **before** requesting review

Builders never see critic transcripts from prior rounds. They receive exactly one thing from the
loop: the current round's single defect. Handing a builder the full critique history reintroduces the
scope creep the single-defect rule exists to prevent.

---

## State 5 — VERIFY

**Deterministic gates run before any LLM ever sees the artifact.** Order matters — cheapest and most
objective first:

1. Build / compile
2. Test suite
3. Lint / AST validity / schema conformance
4. Capture + numeric diff (pixels, telemetry, stdout)

A candidate that fails any gate **does not reach a critic**. The gate failure is that round's defect;
route it straight to REMEDIATE. Spending a critic spawn on something that doesn't compile is pure
waste, and a critic asked to judge broken output will confabulate aesthetic reasons for its verdict.

### Modality table

| Modality | Capture | Compare | ε metric |
|---|---|---|---|
| **Visual / rendering** | `scripts/shotset.mjs` (candidate), `scripts/baseline.mjs` (reference) | `scripts/imagediff.mjs` | pixel diff ratio |
| **Performance** | `scripts/profile.mjs` | percentile deltas | p95 frame time |
| **CLI** | run both binaries on a fixed input corpus, capture stdout/stderr/exit code | normalized text diff | differing-line ratio |
| **API / JSON** | replay a fixed request set against both | schema + value diff | failing-assertion count |
| **Prose / text** | render both to plain text, strip formatting | structural diff + blind critic | defect count |

Captures run in **fresh processes**. `baseline.mjs` and `shotset.mjs` are deliberately separate
executables: reusing one browser page across candidate and reference leaks GPU buffer, font, and
layout state between them, which corrupts the diff in a way that looks like a real result.

Script contracts, output schemas, thresholds, and what to do when a dependency is missing:
`references/harness.md`.

---

## State 6 — ADJUDICATE

### The blind protocol

1. Write both artifacts to `gauntlet/round-N/` as **`slot_x`** and **`slot_y`**.
2. **Randomize** which slot holds the candidate. Record the mapping in `gauntlet/ledger.json`.
3. **Strip origin metadata**: EXIF, PNG text chunks, file headers, generator comments, path hints,
   and any banner identifying authorship. A critic that spots `// generated by builder-agent` in
   slot_x has stopped being blind.
4. Spawn a **fresh `Agent`** whose prompt references only those two paths and the ledger's location
   is never mentioned.

**Never continue a critic via `SendMessage`.** A new `Agent` call is the isolation mechanism —
messaging an existing critic hands it every prior round's context and rebuilds exactly the bias this
whole structure exists to remove. One fresh spawn per adjudication, every time.

### The critic's instruction

Forced binary, never a rubric:

> Perform a blind head-to-head comparison of these two artifacts. Choose which is superior.
> If you pick the other one, output ONLY the single largest defect separating them.

Numeric rubrics (1–10) drift upward across rounds as the judge unconsciously grades on improvement
rather than absolute quality. A binary pick cannot inflate. Full critic prompt:
`references/orchestration.md`.

### Confirming a win

A single blind win is noisy — LLM judges carry real position bias toward one slot. **On a candidate
win, spawn one more fresh critic with the slots swapped.** Only a double win terminates the loop; a
split verdict means the first result was position bias, so treat it as a loss and continue.

This costs one extra spawn and only ever on wins. It's the cheapest available defence against the
loop's most expensive error: stopping early because it thinks it succeeded.

---

## State 7 — REMEDIATE

Route **exactly one defect** — the single largest structural or functional gap — back to the builder.
Suppress cosmetic notes entirely; do not queue them for later.

This is the discipline that makes the loop converge. A builder handed six defects fixes the three
easy ones and reports progress. A builder handed the one thing that actually loses the comparison has
to engage with it.

Increment the round in the ledger, then check every invariant before spawning anything.

---

## Termination invariants

| Invariant | Trips when | Action |
|---|---|---|
| **Success** | Candidate wins two blind adjudications with swapped slots | Stop. Report the winning artifact and round count. |
| **Round ceiling** | Round > 5 for a subtask | Stop. Escalate with the last unresolved defect. |
| **ε breaker** | The modality's ε metric moves < 2% for two consecutive rounds | Stop. Escalate — further rounds are burning budget for noise. |
| **No-op round** | Builder produced no artifact delta | Stop. Escalate — the builder is stuck, not converging. |
| **Budget ceiling** | Spawn count or wall-clock exceeded | Stop. Escalate with work-to-date. |

Every trip **escalates to the human operator**. None of them silently continues, and none of them
quietly relaxes the bar to manufacture a win. Report what was achieved and what remains — a loop that
halts at round 5 with the gap named is a useful result; a loop that redefines the bar until it passes
is worse than no loop.

### On cost ceilings

Dollar-denominated API spend **is not observable from inside a running skill**, so this skill does not
claim to enforce one. What it actually enforces is the proxy: sub-agent spawn count, round count, and
wall-clock, tracked in `gauntlet/ledger.json` by `scripts/ledger.mjs`, which exits non-zero when a
ceiling trips.

`GAUNTLET.md` states this substitution explicitly so the operator knows the guarantee they have.
If you need a true dollar cap, set it at the platform level — the skill cannot see it.

---

## Reference files

| File | Read it when |
|---|---|
| `references/bar-calibration.md` | Proposing benchmarks; repairing a vague bar; checking modality symmetry |
| `references/orchestration.md` | Writing the orchestrator/builder/critic prompts; deciding parallel vs. sequential |
| `references/harness.md` | Wiring verification; script contracts and output schemas; missing dependencies |
| `references/evaluation.md` | Measuring whether the loop itself is working; the four research axes |

## Scripts

Copy `scripts/` into the target project, then adapt selectors, URLs, and viewports:

```bash
cp -r ${CLAUDE_SKILL_DIR}/scripts ./scripts
npm install -D playwright pngjs pixelmatch     # only what the modality needs
```

They are templates, not a framework — they assume nothing about the project beyond Node 18+ and, for
the browser scripts, a resolvable Playwright install.

Copy them rather than running them in place: the scripts resolve `playwright` and `pngjs` from where
they live, so executing them out of the skill directory would look for those packages there instead
of in the project being evaluated.

```bash
# once, at CONTRACT — refuses to overwrite an existing baseline (the bar is frozen)
node scripts/ledger.mjs   init --max-rounds 5 --max-spawns 20 --epsilon 0.02 --epsilon-metric diffRatio
node scripts/baseline.mjs --url <reference-url> --out gauntlet/baseline

# every round
node scripts/shotset.mjs   --url <candidate-url> --out gauntlet/round-1
node scripts/imagediff.mjs --a gauntlet/baseline --b gauntlet/round-1 --out gauntlet/round-1/diff.json
node scripts/profile.mjs   --url <candidate-url> --duration 5000 --out gauntlet/round-1/perf.json
node scripts/ledger.mjs    slots --round 1          # randomized slot assignment
node scripts/ledger.mjs    record --round 1 --verdict slot_y --epsilon-value 0.31 \
                           --spawns 3 --gate build=pass --defect "one sentence"
```

`ledger.mjs record` appends **and** evaluates every invariant, so its exit code is the loop's control
flow: `0` continue · `10` terminate on success · `20` escalate to the operator. Branch on it rather
than re-deciding in prose.
