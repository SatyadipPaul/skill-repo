# Claude Skills Repository

A collection of Claude skills for use in the [Claude.ai](https://claude.ai) Skills feature.

## Skills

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
