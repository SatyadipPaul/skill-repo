---
name: pr-review-agent
description: >
  A structured, mathematically-grounded skill for performing deep PR (Pull Request) code reviews.
  Use this skill whenever a user asks to review a PR, analyze a code change, assess impact of a diff,
  check what a pull request breaks, identify blast radius of changes, audit code modifications, or
  evaluate code quality of a PR. Triggers on phrases like: "review this PR", "what does this change
  affect", "analyze this diff", "is this PR safe to merge", "what's the impact of this change",
  "check this pull request", "review these code changes". Always use this skill for any task involving
  reviewing or analyzing code changes in a repository context — even if the user frames it casually
  like "take a look at this diff" or "does this look OK to merge".
---

# PR Review Agent

A rigorous, step-by-step skill for analysing pull requests using graph theory, program analysis,
and mathematical code metrics. The goal is to determine: what the change does, what it impacts,
how risky it is, and what specifically deserves scrutiny in the review.

---

## Phase 0 — Gather inputs

Before any analysis, collect everything needed. Ask the user for whichever of these are missing:

| Input | How to get it |
|---|---|
| **Diff / patch** | Raw `git diff`, GitHub PR diff URL, or pasted diff text |
| **Repo access** | Local path, cloned repo, or file tree listing |
| **Language(s)** | Infer from file extensions in the diff |
| **PR description** | Title + body (optional but improves context) |
| **Test suite info** | Are there existing tests? CI config? |

If the user provides a GitHub PR URL, ask them to paste the raw diff or key changed files directly
into the conversation, since you cannot authenticate to GitHub.

Once inputs are collected, proceed through Phases 1–6 in order. Do not skip phases — each feeds
the next. Report findings at the end of each phase before proceeding.

---

## Phase 1 — Parse and classify the diff

### 1.1 Extract changed nodes

Parse the diff to identify every changed code entity. For each changed hunk, record:

```
changed_nodes = []
for each file in diff:
    for each hunk in file:
        identify: function/method/class/module added, removed, or modified
        record: { file, entity_name, entity_type, change_type, lines_changed }
```

**Entity types to track:**
- Function / method (most common)
- Class definition
- Module-level variable or constant
- Import / dependency declaration
- Configuration value
- Interface / type definition
- Test function

### 1.2 Classify each change using the Gupta taxonomy

For every changed entity, assign one or more of these four change types. The classification
determines which graph to traverse in Phase 2.

| Type | Definition | Signal in diff | Graph to use |
|---|---|---|---|
| **Functional** | Return values, outputs, or side-effects altered | Body of function changed; different return statement | Call graph (forward) |
| **Logical** | Control flow altered — branches, loops, conditions | `if`/`else`/`for`/`switch` added, removed, or restructured | CFG forward slice |
| **Structural** | Code entity added or deleted | `+class`, `+def`, `-def`, new file, deleted file | Class/module hierarchy |
| **Behavioural** | Execution order or entry/exit points changed | Constructor order, middleware sequence, event hook position | Full PDG slice |

Report a table: `entity | change_type | lines_changed | file`

---

## Phase 2 — Build the dependency graph (static analysis)

Choose the graph depth based on what's available. Use the deepest level accessible.

### Level A — Module Dependency Graph (always possible)

Parse import/require/use statements across the repo to build a directed graph where:
- Nodes = files / modules
- Edges = `A imports B` (A depends on B)

```
G_module = directed graph
for each file:
    for each import statement:
        add edge: file → imported_module
```

Run BFS from every changed file:
```
impact_L1 = direct importers of changed files      (BFS depth 1)
impact_L2 = importers of importers                 (BFS depth 2)
blast_radius = max BFS depth until no new nodes
```

**Rule:** Any module at BFS depth ≤ 2 is a primary review target.

### Level B — Call Graph (if source is readable)

Build a directed call graph where:
- Nodes = functions/methods
- Edges = `A calls B`

For each changed function C:
```
direct_callers(C)   = { F : F calls C }          # forward impact (who calls changed code)
direct_callees(C)   = { F : C calls F }          # backward impact (what changed code relies on)
transitive_callers  = BFS(call_graph, C, direction=REVERSE)
```

**Fan-in rule:** `fan_in(C) = |direct_callers(C)|`
- fan_in ≥ 10 → high blast radius, mandatory thorough review
- fan_in 3–9 → medium blast radius, review callers
- fan_in 0–2 → low blast radius, leaf function

### Level C — Program Dependence Graph / forward slice (deepest, most precise)

If you have enough source context, apply forward program slicing:

```
ForwardSlice(statement S) =
    all statements that S can influence via data or control dependence

impact_set = ⋃ ForwardSlice(s) for all changed statements s
```

Data dependence: S writes variable X → any statement that reads X is impacted.
Control dependence: S is a branch → all statements inside that branch are impacted.

This eliminates false positives from pure reachability — only genuinely dependent code is flagged.

**For structural changes (new/deleted entities):**
- Deletion: all direct callers immediately break → Ca nodes impacted, severity = CRITICAL
- Addition: check if existing code is expected to call it; look for interface contracts

**For inheritance changes:**
- Identify the class hierarchy: base class → subclasses → sub-subclasses
- Any change to a base class method propagates to all overriding subclasses
- Impact count = sum of all descendants in the inheritance tree

---

## Phase 3 — Score each impacted node

For every node in the impact set, compute a composite risk score. Report results as a ranked table.

### 3.1 Metric definitions

**Afferent Coupling (Ca)** — how many modules depend on this one (fan-in at module level).
Higher Ca = wider blast radius if this module has a bug introduced.

**Efferent Coupling (Ce)** — how many modules this one depends on (fan-out).
Higher Ce = more external breakage risk; this module assumes more contracts.

**Instability (I):**
```
I = Ce / (Ca + Ce)     range [0, 1]
I → 0 = stable (many depend on it, it depends on few)
I → 1 = volatile (it depends on many, few depend on it)
```
Changing a low-I (stable) node is high-risk. Changing a high-I (volatile) node is lower-risk.

**Cyclomatic Complexity (CC):**
```
CC = E - N + 2P
E = edges in control flow graph
N = nodes in control flow graph
P = connected components (1 for a single function)
```
CC > 10 = complex, hard to reason about, high test requirement.
Delta CC from the PR = how many new execution paths were introduced.

**Structural Complexity (SC) — Card–Glass:**
```
SC(m) = fan_out(m)²
```
A function calling 5 others has SC = 25; calling 10 others has SC = 100. Quadratic penalty
makes high fan-out very visible.

### 3.2 Composite risk score

For each impacted node v, compute:

```
risk_score(v) = PageRank(v) × CC(v) × (1 - I(v)) × log(1 + Ca(v))
```

Where PageRank(v) approximates structural centrality (how "load-bearing" the node is).
If a full PageRank computation is not feasible, use `Ca(v) / total_nodes` as a proxy.

Normalise all scores to [0, 1] and rank descending. Top 20% = mandatory review focus.

### 3.3 Risk tier table

| Score range | Tier | Action |
|---|---|---|
| 0.75 – 1.0 | 🔴 Critical | Block merge until explicitly verified |
| 0.50 – 0.74 | 🟠 High | Requires thorough line-by-line review + test evidence |
| 0.25 – 0.49 | 🟡 Medium | Review logic and check for edge cases |
| 0.00 – 0.24 | 🟢 Low | Spot-check; no blocking concern |

---

## Phase 4 — Surface hidden coupling (git history analysis)

Static graphs miss implicit coupling: shared config, parallel schema migrations, implicit
contracts enforced by convention rather than code.

### 4.1 Co-change frequency

If git log is accessible:

```
for each changed file A:
    co_changed_files = files that appeared in commits alongside A
    P(B | A) = commits(A ∩ B) / commits(A)
    Lift(A, B) = P(B | A) / P(B)
```

**Rule:** `Lift(A, B) > 1.5` AND B is NOT in the static impact set → hidden dependency.
Flag B for manual inspection. These are the most dangerous blind spots.

### 4.2 Churn metrics

```
churn(file) = lines added + lines deleted over last 90 days
high_churn_threshold = top 20% by churn in the repo
```

A changed file that is also high-churn is inherently volatile. Changes to it carry
accumulated technical debt risk beyond what static analysis shows.

### 4.3 Defect history

If issue/bug tracking data is accessible:
- Files with > 3 bug fixes in the last 6 months are fragile
- Changes touching these files require extra scrutiny regardless of static risk score

---

## Phase 5 — Code quality review

Perform a targeted quality review on the changed code, weighted by Phase 3 risk scores.
Spend more time on high-risk nodes.

### 5.1 Correctness checks

For each changed function/method, verify:

- [ ] **Logic correctness** — does the new logic match the stated intent in the PR description?
- [ ] **Edge cases** — null/None/undefined inputs, empty collections, zero values, max values
- [ ] **Error handling** — are exceptions caught at the right level? Are error messages useful?
- [ ] **Boundary conditions** — off-by-one errors, inclusive vs exclusive ranges, index bounds
- [ ] **Concurrency** — if async/threaded: race conditions, shared state mutation, deadlock risk
- [ ] **Security** — injection vectors, authentication bypass, insecure deserialization, secrets in code

### 5.2 Design checks

- [ ] **Single Responsibility** — does each changed class/function do one thing? (LCOM proxy)
- [ ] **Interface stability** — do any public API signatures change? If yes, is it backward-compatible?
- [ ] **Dependency direction** — do new imports respect the existing architectural layers?
- [ ] **Abstraction level** — is new code at the right level of abstraction for its module?

### 5.3 Test coverage assessment

```
changed_functions = set of all modified functions
tested_functions  = changed_functions ∩ functions called in test files
coverage_ratio    = |tested_functions| / |changed_functions|
```

- coverage_ratio < 0.5 and risk tier is High/Critical → flag as test gap, recommend blocking
- New logical branches (CC delta > 0) require new test cases equal to delta CC
- For each deleted function: confirm no test is silently passing on a stub/mock of deleted code

### 5.4 Naming and documentation

- [ ] Names communicate intent at the appropriate level of abstraction
- [ ] Complex logic has inline explanation (not just "what" but "why")
- [ ] Public APIs have updated docstrings/JSDoc/type hints
- [ ] Changelog or PR description reflects the actual change made

---

## Phase 6 — Synthesise and report

Produce a structured PR review report with the following sections. Always include all sections,
even if empty (say "None found" rather than omitting).

---

### PR Review Report template

```markdown
# PR Review: [PR title or description]

## Summary
[2–3 sentence plain-language description of what this PR does and why.]

## Change classification
| Entity | File | Change type | Lines |
|--------|------|-------------|-------|
| ...    | ...  | Functional/Logical/Structural/Behavioural | N |

## Impact analysis

### Blast radius
- Direct dependents (BFS depth 1): N files/modules
- Transitive dependents (BFS depth 2+): N files/modules
- Impact set size: N entities

### Risk-ranked impact table
| Entity | Ca | CC | Instability | Risk score | Tier |
|--------|----|----|-------------|------------|------|
| ...    | N  | N  | 0.xx        | 0.xx       | 🔴/🟠/🟡/🟢 |

### Hidden coupling flags
[List any files with Lift > 1.5 from co-change analysis, or "None found".]

## Critical findings
[Numbered list of blocking issues. Each finding must include: entity name, file:line,
description of the problem, and recommended fix.]

## Warnings
[Non-blocking issues that should be addressed before merge or in a follow-up.]

## Test gap analysis
- Coverage ratio: X/Y changed functions have tests (Z%)
- Missing tests for: [list]
- New branches requiring tests: CC delta = N → N new test cases needed

## Recommendations
- [ ] BLOCK: [reason, if any]
- [ ] REQUIRE before merge: [specific actions]
- [ ] SUGGEST as follow-up: [non-blocking improvements]

## Verdict
**APPROVE / REQUEST CHANGES / BLOCK**
Confidence: [High / Medium / Low based on how much source context was available]
```

---

## Shortcuts and heuristics

When full static analysis is not feasible (e.g. only a partial diff is available), apply these
quick rules to approximate risk:

| Signal | Quick risk estimate |
|---|---|
| Changed file has 0 tests | +High risk |
| Changed function has CC > 15 | +High risk |
| Changed function fan-in > 10 | +High risk |
| Changed file is a shared utility/helper | +High risk |
| PR touches > 5 unrelated files | +High risk (scatter-shot change) |
| Deleted public API method | Critical — always block |
| Changed auth/session/permissions code | Critical — always block |
| Changed cryptography or secret-handling code | Critical — always block |
| Change is purely additive (new function, new file) | -Lower risk |
| Change is inside a test file only | -Lower risk |
| Change is formatting/whitespace only | -Minimal risk |

---

## Worked example (mental model)

Suppose the diff changes `UserService.authenticate()`:

1. **Phase 1:** Classified as Functional (return value changes) + Logical (new `if` branch).
2. **Phase 2:** Call graph shows 12 callers (fan-in = 12). Module graph: 4 modules import UserService.
3. **Phase 3:** CC delta = +2 (two new paths). Ca = 12. I = 0.2 (stable). Risk score = high.
4. **Phase 4:** Git log shows `SessionManager` always commits alongside `UserService`. Not in static graph → hidden coupling flagged.
5. **Phase 5:** New branch skips MFA check when `user.role == 'admin'` — security finding.
6. **Phase 6:** Report: BLOCK. Critical finding: MFA bypass. Missing tests for two new branches.

---

## Reference: key formulae

```
# Instability
I(m)       = Ce(m) / (Ca(m) + Ce(m))

# Cyclomatic complexity
CC(f)      = E - N + 2P     (on control flow graph of f)

# Structural complexity (Card–Glass)
SC(m)      = fan_out(m)²

# Composite risk score
risk(v)    = PageRank(v) × CC(v) × (1 - I(v)) × log(1 + Ca(v))

# Co-change lift
Lift(A,B)  = P(B|A) / P(B)  =  [commits(A∩B)/commits(A)] / [commits(B)/total_commits]

# Test coverage ratio
coverage   = |tested_changed_functions| / |all_changed_functions|

# Minimum new tests needed
new_tests  ≥ ΔCC  (for each changed function with ΔCC > 0)
```
