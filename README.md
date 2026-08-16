# Claude Skills Repository

A collection of Claude skills for use in the [Claude.ai](https://claude.ai) Skills feature.

## Skills

### ⚔️ gauntlet-loop
An adversarial builder/critic loop that iterates an artifact until a **blind judge picks it over a named, fetchable benchmark**.

Use this skill when output needs to be driven to match a specific real-world reference rather than merely "finished" — or when an existing autonomous loop is drifting on moving goalposts and unbounded token burn. It refuses to start until the quality bar is *named, fetchable, and comparable*, isolates each critic in a fresh context, runs deterministic tool gates before any LLM judgement, and halts on explicit invariants.

**Trigger phrases:** "gauntlet loop", "iterate until it beats", "match the quality of", "compare against a benchmark", "builder critic loop", "blind A/B my output", "keep refining until it wins"

```
gauntlet-loop/
├── SKILL.md
├── references/
│   ├── bar-calibration.md
│   ├── orchestration.md
│   ├── harness.md
│   └── evaluation.md
└── scripts/
    ├── _capture.mjs
    ├── baseline.mjs
    ├── shotset.mjs
    ├── imagediff.mjs
    ├── profile.mjs
    └── ledger.mjs
```

The `scripts/` directory is a runnable verification harness (Node 18+, ESM) meant to be copied into the target project. Browser capture needs `playwright`; pixel diffing needs `pngjs`, with `pixelmatch` optional.

**Installed for Claude Code** via `.claude/skills/gauntlet-loop` → a symlink to this folder, so `/gauntlet-loop` works in any session started in this repo without a second copy of the files to keep in sync.

---

### 🎨 framer-motion-designer
Visual UX animation patterns using Motion for React (Framer Motion) — organized by **design intent and feel**, not by API.

Use this skill when you want to know *how* something should animate, what animation fits a UX pattern, or want drop-in component templates.

**Trigger phrases:** "make this feel smooth", "animate this card", "how should a modal animate", "make the list stagger", "what spring should I use", "make it feel like iOS"

```
framer-motion-designer/
├── SKILL.md
└── references/
    ├── feel-guide.md
    └── templates.md
```

---

### 🛠️ framer-motion-developer
Deep API architecture and advanced code patterns for Motion for React (Framer Motion).

Use this skill when you need to know *how* Motion works under the hood, which API or hook to use, MotionValues, imperative animation, bundle optimization, or SSR/hydration.

**Trigger phrases:** "motion value vs state", "useAnimate vs declarative", "how does FLIP work", "bundle size", "LazyMotion", "useMotionValueEvent", "spring physics model"

```
framer-motion-developer/
├── SKILL.md
└── references/
    └── advanced-patterns.md
```

---

## Usage

These skills are designed to be uploaded to Claude's Skills feature. Each skill folder contains a `SKILL.md` as the entry point, with additional reference files in the `references/` subdirectory.
