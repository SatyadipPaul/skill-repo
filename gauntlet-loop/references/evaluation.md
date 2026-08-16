# Evaluation

How to measure whether the loop itself is working — as opposed to whether any single run succeeded.

This is a research protocol, not something the skill executes. No eval runner ships with this skill.
What does ship is the ledger schema: `scripts/ledger.mjs` records the fields these axes need, so the
data exists after the fact if you decide to analyze it.

---

## Why measure the loop at all

Each structural choice in this skill — fresh critic context, binary verdicts, sequential ownership for
coupled modules, a 5-round ceiling — is a hypothesis about what makes adversarial iteration converge.
They're defensible on reasoning alone, but they're only *known* to be right if measured. The four axes
below are how you'd find out, and how you'd tune the constants (the 2% ε, the round ceiling) to your
own workload rather than inheriting defaults.

---

## Axis 1 — Context isolation ablation

**Question:** Does a fresh-context critic actually outperform one that saw the build?

**Protocol.** Run the same task corpus twice, varying only the critic:
- **Control:** fresh `Agent` spawn each round (the shipped behaviour)
- **Ablated:** critic continued via `SendMessage`, carrying prior rounds

**Measure:**
- Rounds to convergence
- **Defect leakage** — critic outputs referencing prior rounds, builder rationale, or effort
  ("this is much improved", "the earlier version had…"). Any such reference is leakage; count them.
- **False-win rate** — runs declared successful whose winning artifact loses to the reference under a
  clean-room re-adjudication by an uninvolved fresh critic

The prediction is that the ablated arm converges *faster* and is *more often wrong* — it grades on
improvement, not absolute quality. If false-win rate doesn't rise, the isolation machinery is costing
spawns for nothing and should be simplified.

---

## Axis 2 — Evaluative mode comparison

**Question:** Do binary verdicts beat numeric rubrics?

**Protocol.** Same corpus, varying only the critic's answer format:
- **A:** forced binary pick (shipped)
- **B:** 1–10 rubric, terminate when the candidate's score ≥ the reference's

**Measure:**
- **Score inflation slope** — regress assigned score on round number in arm B. A positive slope with
  no corresponding quality gain is drift.
- Iteration count to termination in each arm
- False-win rate, measured as in Axis 1
- **Verdict stability** — re-run the final adjudication 5 times with fresh critics; how often does the
  verdict flip? Binary should be more stable than a threshold crossing on a drifting scale.

---

## Axis 3 — Coupling stress test

**Question:** Does forcing sequential ownership on coupled subsystems actually prevent integration
failure, and what does it cost?

**Protocol.** Build a corpus of tasks with known coupling structure — some with genuinely disjoint
modules, some sharing mutable render or global state. Run each under:
- **A:** the coupling classifier from `orchestration.md` (shipped)
- **B:** unconstrained parallel fan-out for everything

**Measure:**
- **Integration failure rate** — builds where every module passed its own tests but the integration
  pass failed
- **Wall-clock** per task (the cost of serialization)
- **Rework rounds** caused by conflicting concurrent edits

The interesting output is the crossover: how much coupling has to exist before serialization's
wall-clock cost is repaid by avoided rework. That's what tells you whether the classifier's default
("when in doubt, serialize") is set correctly for your workload.

---

## Axis 4 — Economic solved-cost ratio

**Question:** What does one unit of improvement cost, and where should the loop actually stop?

**Definition:**

```
solved_cost_ratio = Δ(quality metric) / Δ(spawns + tool invocations)
```

Computed per round, using the modality's ε metric as the quality term.

**Measure per round:** ε value, ε delta from the previous round, spawns consumed, tool invocations,
wall-clock.

**Analysis.** Plot cumulative ε improvement against cumulative spend. The curve is typically concave —
early rounds buy large gains cheaply, late rounds buy noise expensively. The optimal cutoff is where
the marginal ratio falls below your threshold of interest, and it is **empirical, not the 2% default
this skill ships with**. Two percent is a starting guess; measured against your own corpus it will
likely want to move, and it may well differ by modality.

---

## What the ledger records

`scripts/ledger.mjs` writes one entry per round with the fields all four axes need:

```json
{
  "round": 2,
  "timestamp": "2026-08-16T10:31:00.000Z",
  "criticMode": "binary",
  "criticContext": "fresh",
  "slotMapping": { "slot_x": "candidate", "slot_y": "reference" },
  "verdict": "slot_y",
  "candidateWon": false,
  "confirmationRun": false,
  "defect": "Contact shadows terminate abruptly at 2px instead of softening over distance",
  "gates": { "build": "pass", "tests": "pass", "lint": "pass" },
  "epsilonMetric": "diffRatio",
  "epsilonValue": 0.31,
  "epsilonDelta": 0.11,
  "spawns": 4,
  "toolInvocations": 12,
  "wallClockMs": 184000,
  "degradations": []
}
```

`slotMapping` is recorded per round precisely because randomization means it differs each time —
without it you cannot audit after the fact whether position bias explains a verdict, which is the
whole point of Axis 1's false-win measurement.

`degradations` records any gate that fell back to a weaker check because a dependency was missing.
A run with a non-empty `degradations` array verified less than it claims to have, and should be
excluded from cross-run comparison rather than silently pooled with clean runs.
