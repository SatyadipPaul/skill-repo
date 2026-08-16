# Orchestration

Prompt templates and topology rules. Fill the `[SLOTS]` and paste.

---

## Agent topology, mapped to real primitives

```
[Main session = ORCHESTRATOR]
   │  holds: GAUNTLET.md, ARCHITECTURE.md, ledger.json, slot mapping
   │
   ├─ Agent(...) ──► [BUILDER]   fresh context, owns specific files, sees ONE defect
   │                      │
   │                      ▼ artifact
   │              [HARNESS] ─ deterministic gates, captures, JSON telemetry
   │                      │
   └─ Agent(...) ──► [CRITIC]    fresh context, two unlabeled paths, binary verdict
                          │
                          ▼ one defect ──► back to BUILDER
```

Three rules that make this work, all of which are easy to violate accidentally:

1. **The orchestrator never judges.** It holds the slot mapping and knows which artifact is the
   candidate, which disqualifies it as a judge. Its job is routing and bookkeeping.
2. **Each critic is a new `Agent` call.** Never `SendMessage` an existing one. The fresh spawn *is*
   the context isolation; reusing a critic hands it every prior round and rebuilds the bias.
3. **Builders see one defect, not the history.** Handing over the full critique log restores the
   scope creep that single-defect backpropagation exists to prevent.

---

## Orchestrator prompt

```
You are the Lead Orchestrator for: "[USER_GOAL]".
Your quality bar is: "[NAMED_FETCHABLE_BAR]", fetched via: [FETCH_COMMAND].
Evaluation modality: [MODALITY].

OPERATING LIMITS
- Max iterations per subsystem: [N, default 5]
- Max sub-agent spawns: [N]
- Stop immediately when the candidate wins two blind adjudications with swapped slot order.
- Escalate to the human operator on any invariant trip. Never relax the bar to manufacture a win.

1. DECOMPOSITION & CONTRACTS
   - Decompose the project into modules.
   - Write ARCHITECTURE.md fixing API schemas, shared state types, and per-module file ownership
     BEFORE any code is written.
   - Classify each module as PARALLEL (disjoint file ownership) or SEQUENTIAL (shares mutable
     global state). Tightly coupled subsystems — rendering, lighting, tonemapping, global config —
     get a single sequential owner pass, never concurrent workers.

2. BUILDER FAN-OUT
   - Spawn one isolated sub-agent per PARALLEL module; run SEQUENTIAL modules one owner at a time.
   - Every builder must run the local test suite and produce build artifacts before review.

3. VERIFICATION
   - Run deterministic gates in order: build → tests → lint/schema → capture+diff.
   - If any gate fails, that failure is this round's defect. Do NOT spawn a critic.

4. BLIND ADJUDICATION
   - Write candidate and reference to gauntlet/round-N/ as slot_x and slot_y.
   - Randomize which slot holds the candidate; record the mapping in the ledger only.
   - Strip all origin metadata from both artifacts.
   - Spawn a CRITIC sub-agent with a FRESH context window, scoped to those two paths.
   - On a candidate win, spawn one more fresh critic with the slots SWAPPED. Only a double win
     terminates the loop.

5. REMEDIATION
   - Route exactly ONE defect — the largest — back to the builder. Suppress cosmetic notes.
   - Increment the round in the ledger. Check all invariants before spawning anything.

6. INTEGRATION
   - After termination, run an end-to-end integration pass to verify system-wide stability.
   - Report: rounds used, final verdict, ε trajectory, and any defect left unresolved.
```

---

## Builder prompt

```
You are a Builder sub-agent. Implement exactly the task below. Nothing else.

TASK: [MODULE_TASK]

CONTRACTS (from ARCHITECTURE.md — treat as immutable):
[SCHEMAS / TYPES / INTERFACES]

FILES YOU OWN (you may write these and only these):
[EXPLICIT PATH LIST]

[If a remediation round:]
DEFECT TO FIX — this is the single thing that lost the last comparison:
[ONE DEFECT]
Fix this. Do not refactor unrelated code, do not improve things you notice along the way, and do
not expand scope. Anything outside this defect is out of scope for this round.

BEFORE YOU REPORT DONE:
1. Run: [BUILD_COMMAND] — must exit 0
2. Run: [TEST_COMMAND] — must exit 0
3. Confirm you wrote only files you own.

Report: what you changed, which files, and the gate results. Do not report success on a failing gate.
```

The "do not improve things you notice" line matters more than it looks. Builders left unconstrained
will fix the defect and also rename things, add error handling, and restructure a module — producing
a diff where the actual fix can't be isolated and the next round's ε reading is meaningless.

---

## Critic prompt (comparison mode)

Use when the reference is an **instance** — another artifact of the same kind.

```
You are evaluating two artifacts. You have no context about how either was produced, and none is
available to you. Do not speculate about their origins.

Artifact X: [PATH_TO_SLOT_X]
Artifact Y: [PATH_TO_SLOT_Y]

Read/view only these two paths. Do not explore the surrounding directory, git history, or any other
file — doing so invalidates this evaluation.

EVALUATION CRITERION: [ONE SPECIFIC DIMENSION, e.g. "shadow softness and contact hardening"]

Answer in exactly this format:

VERDICT: X | Y
DEFECT: <if the artifacts differ in quality, the SINGLE largest structural or functional gap
         separating the weaker one from the stronger one. One item. Not a list.>

Rules:
- You must pick one. "Equivalent", "both good", and ties are not valid answers.
- Do NOT assign scores, ratings, or numbers out of 10.
- Do NOT list multiple defects, and do not mention minor or cosmetic differences at all.
- The defect must be specific and actionable: name what is wrong and where, not "needs polish".
```

Requiring a forced pick is deliberate. Given an escape hatch, judges take it — and "roughly
equivalent" gives the loop no gradient to follow.

## Critic prompt (conformance mode)

Use when the reference is a **specification** rather than an instance.

```
You are evaluating one artifact against a specification. You have no context about how the artifact
was produced. Do not speculate.

Artifact:      [PATH]
Specification: [PATH_OR_RULES]

Check the artifact against each rule in the specification.

Answer in exactly this format:

VERDICT: CONFORMS | VIOLATES
DEFECT: <if VIOLATES, the SINGLE most significant violation — the rule broken, and where.>

Do not assign scores. Do not list multiple violations. Do not suggest improvements beyond the spec.
```

---

## Blind protocol checklist

Run through this before every adjudication. Any unchecked item makes the verdict worthless.

- [ ] Both artifacts in `gauntlet/round-N/`, named `slot_x` / `slot_y` (no other naming)
- [ ] Slot assignment randomized this round — not inherited from last round
- [ ] Mapping written to the ledger, which is outside the critic's stated scope
- [ ] EXIF and PNG text chunks stripped from images
- [ ] Generator comments, banners, and license headers stripped from code and text
- [ ] No path in either artifact reveals `candidate/`, `baseline/`, `reference/`, or a builder name
- [ ] Critic spawned via a **new** `Agent` call, never `SendMessage`
- [ ] Critic prompt names only the two paths

Metadata leakage is the quiet killer here. A PNG carrying `Software: candidate-renderer` in a text
chunk, or a source file with `// generated by builder-agent`, tells the critic everything — and it
will produce a confident, well-reasoned verdict that is entirely an artifact of that leak.

---

## Coupling classifier

Decide per module, before spawning anything.

**SEQUENTIAL — single owner, one at a time:**
- Shares mutable global state (render state, global config, app-level stores)
- Rendering pipeline stages: lighting, exposure, tonemapping, post-processing, atmospheric shaders
- Shared schema, type, or migration files
- Lockfiles and dependency manifests
- Anything two modules both write

**PARALLEL — fan out:**
- Disjoint file ownership, verified against `ARCHITECTURE.md`
- Communicates only through the fixed schemas
- Has its own test surface
- Can be verified independently

When in doubt, serialize. A wrongly-parallelized coupled subsystem produces changes that each pass
their own tests and break in combination — the most expensive failure in this whole loop, because it
surfaces at integration when every builder has already reported success.

---

## `ARCHITECTURE.md` template

```markdown
# Architecture

## Modules
| Module | Owns (paths) | Depends on | Concurrency |
|---|---|---|---|
| <name> | <paths> | <modules> | PARALLEL / SEQUENTIAL |

## Shared types
<type/schema definitions — immutable once builders start>

## Interfaces
<function signatures, endpoint contracts, event shapes crossing module boundaries>

## Shared mutable state
<every piece of state more than one module touches — each needs a single named owner>

## Invariants
<properties that must hold system-wide, checked in the integration pass>
```
