# Feel Guide — Dialing in the Right Animation

## The Physics Intuition

Think of spring settings like tuning a real spring:
- **Stiffness** = how tight the coil is → tighter = snappier
- **Damping** = how much oil is in the shock absorber → more = less bounce
- **Mass** = how heavy the object attached to the spring is → heavier = slower, more dramatic

---

## Presets by Product Personality

### Enterprise / SaaS (clean, efficient, trustworthy)
```tsx
{ type: "spring", stiffness: 400, damping: 35 }
// Durations feel short. No bounce. Confident.
```

### Consumer / Mobile app (iOS-like, satisfying)
```tsx
{ type: "spring", stiffness: 300, damping: 30 }
// Slight natural deceleration. Feels physical.
```

### Creative / Portfolio (dramatic, editorial)
```tsx
{ type: "tween", ease: "easeOut", duration: 0.6 }
// Longer holds. Purposeful pacing.
```

### Playful / Kids / Gaming (bouncy, energetic)
```tsx
{ type: "spring", stiffness: 400, damping: 8, mass: 0.8 }
// Overshoots and bounces back. Fun.
```

### Financial / Medical (precise, no-nonsense)
```tsx
{ type: "tween", ease: "easeInOut", duration: 0.2 }
// Almost no animation. Functional only.
```

---

## Debugging "Something feels off"

| Problem | Fix |
|---------|-----|
| Animation feels too slow | Reduce `duration` or increase `stiffness` |
| Animation feels too fast / abrupt | Reduce `stiffness` or add `duration` |
| Too bouncy / distracting | Increase `damping` |
| Not bouncy enough / robotic | Decrease `damping` |
| Heavy, dramatic (good or bad) | Increase `mass` |
| Feels stiff mid-interaction (interrupted) | Switch to `spring` — it absorbs velocity |
| Element stutters while hovering | Remove Tailwind `transition-*` classes |
| Exit animation not playing | Element must be a direct child of `AnimatePresence` + has a `key` |
| Mobile hover state sticks | This is native CSS — Motion's `whileHover` is already touch-safe |
| Modal flickers on open | Add `initial={false}` to `AnimatePresence` if it's always mounted |

---

## Easing Curves for Tween — When to Use Each

```
linear        → Spinning loaders, progress bars (constant velocity)
easeOut       → Elements entering screen (fast start, gentle land) ← most common
easeIn        → Elements leaving screen (gentle start, fast exit)
easeInOut     → Back-and-forth, reversible states
circOut       → Snappy, slightly mechanical — great for UI panels
backOut       → Slight overshoot — friendly, not bouncy
anticipate    → Pulls back before going — cartoon-style
```

---

## Transition Duration by Interaction Scale

| Scale of change | Range | Examples |
|-----------------|-------|---------|
| Micro (state hint) | 80–150ms | Checkbox check, button press |
| Small UI | 150–250ms | Dropdown open, tooltip appear |
| Medium UI | 250–350ms | Modal, drawer, sheet |
| Page / route | 300–500ms | Tab switch, page transition |
| Hero / reveal | 400–700ms | Section entrance, feature reveal |
| Ambient loop | 1.5–4s | Background pulse, floating effect |

---

## Stagger Timing Guide

| List size | staggerChildren | Feel |
|-----------|----------------|------|
| 3–5 items | 0.10–0.15s | Deliberate, cinematic |
| 6–10 items | 0.06–0.09s | Flowing, energetic |
| 10–20 items | 0.03–0.05s | Quick cascade |
| 20+ items | 0.01–0.02s | Almost instant but still feels alive |

Too slow = feels broken. Too fast = indistinguishable from no stagger.

---

## Scroll Animation Pacing

```tsx
// Aggressive (triggers early, dramatic)
viewport={{ once: true, margin: "-50px" }}
transition={{ duration: 0.7, ease: "easeOut" }}

// Standard (balanced)
viewport={{ once: true, margin: "-100px" }}
transition={{ duration: 0.5, ease: "easeOut" }}

// Conservative (triggers late, functional)
viewport={{ once: true, amount: 0.4 }}
transition={{ duration: 0.3, ease: "easeOut" }}
```

---

## Parallax Speed Reference

```tsx
// Subtle (barely perceptible depth)
["-5%", "5%"]

// Standard parallax
["-15%", "15%"]

// Dramatic / hero
["-30%", "30%"]

// Extreme (only for full-bleed backgrounds)
["-50%", "50%"]
```
Scale up `scale` on the image (e.g., `scale: 1.3`) so it never reveals white space.
