---
name: framer-motion-developer
description: >
  Deep API architecture and advanced code patterns for Motion for React (Framer Motion). Use this skill
  when a developer asks about HOW Motion works under the hood, which API or hook to use, MotionValues,
  imperative animation, bundle optimization, SSR/hydration, custom component integration, performance
  architecture, scroll engines, layout FLIP internals, LazyMotion tree-shaking, useAnimate sequences,
  useTransform pipelines, useMotionValueEvent, AnimatePresence lifecycle hooks, variants propagation model,
  dragControls, or anything requiring architectural decision-making about the Motion library. Trigger on:
  "motion value vs state", "useAnimate vs declarative", "how does FLIP work", "bundle size", "LazyMotion",
  "SSR hydration", "motion.create()", "useMotionValueEvent", "usePresence", "tree-shaking", "compositor
  thread", "WAAPI", "spring physics model", "inertia transition", "dragControls", "forwardRef with motion",
  or any question about internal mechanics, performance trade-offs, or advanced API usage.
---

# Motion for React — Developer Architecture Skill

**Package:** `motion` (v12+) | **Docs:** https://motion.dev/docs/react

```bash
npm install motion
```
```tsx
import { motion, AnimatePresence, MotionConfig, LayoutGroup, LazyMotion, m } from "motion/react"
import { useScroll, useTransform, useSpring, useMotionValue, useMotionTemplate,
         useVelocity, useMotionValueEvent, useAnimate, useInView, useReducedMotion,
         usePresence, useDragControls } from "motion/react"
// RSC / Next.js: import * as motion from "motion/react-client"
```

---

## ① Which API should I use?

```
GOAL                                         → API
──────────────────────────────────────────────────────────────────
Animate a standard HTML/SVG element          → <motion.div> props
Animate a custom React component             → motion.create(Component)
Animate when a value changes (declarative)   → animate prop on <motion>
Animate in response to specific events       → useAnimate (imperative)
Animate a sequence of multiple elements      → useAnimate with stagger()
Drive animation from scroll position         → useScroll + useTransform
Drive animation from another animation       → useTransform (pipeline)
Smooth out a jerky MotionValue               → useSpring
Track velocity of a MotionValue              → useVelocity
Build a complex CSS string from MV           → useMotionTemplate
React to MotionValue changes without render  → useMotionValueEvent
Keep element in DOM during exit animation    → AnimatePresence
Control exit timing manually                 → usePresence
Trigger drag from a different element        → useDragControls
Optimise bundle size                         → LazyMotion + <m>
Check if element is in viewport              → useInView / whileInView
```

---

## ② Rendering Architecture

### How Motion bypasses React

```
React state change  →  React re-render  →  Virtual DOM diff  →  DOM update
                                                                (60x/sec = catastrophic)

Motion animation    →  rAF / WAAPI  →  Direct ref.style mutation  →  DOM update
                                       (bypasses VDOM entirely — zero re-renders)
```

**Execution path selection** (automatic, per property):
1. **WAAPI + ScrollTimeline** (compositor thread, true 120fps) — `opacity`, `transform`, scroll-linked
2. **requestAnimationFrame JS loop** — spring physics, SVG path morphing, independent transforms

### SSR / Hydration

Motion reflects `initial` state as inline styles on the server:
```tsx
// Server outputs: style="opacity:0; transform:translateX(100px)"
<motion.div initial={{ opacity: 0, x: 100 }} animate={{ opacity: 1, x: 0 }} />
```
- Prevents CLS (Cumulative Layout Shift) and hydration flickers
- `initial={false}` disables enter animation but still renders final state on server

---

## ③ motion.create() — Custom Components

```tsx
// ✅ Always outside render — never inside a component function
const MotionCard = motion.create(Card)

// Card must forward ref to the animatable DOM node:
// React 18:
const Card = React.forwardRef<HTMLDivElement, CardProps>((props, ref) => (
  <div ref={ref} {...props} />
))
// React 19 (ref as prop):
const Card = ({ ref, ...props }: CardProps & { ref?: Ref<HTMLDivElement> }) => (
  <div ref={ref} {...props} />
)

// Usage — accepts all motion props:
<MotionCard animate={{ x: 100 }} whileHover={{ scale: 1.05 }} layout />

// Forward motion props into the component (rare):
motion.create(Card, { forwardMotionProps: true })

// Custom DOM element:
const MotionElement = motion.create("custom-element")
```

**Why it breaks inside render:**
Every call to `motion.create()` produces a new React component identity. Inside a render function, React sees a new component type on every render — it unmounts and remounts the element, destroying all animation state and active transitions.

---

## ④ Variants — Propagation Model

Variants flow **top-down** through the React tree via React context. Any `motion` child that defines matching variant keys will animate automatically when the parent's `animate` changes — without needing its own `initial`/`animate` props.

```tsx
const parent = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      when: "beforeChildren",     // parent completes before children start
      staggerChildren: 0.07,      // offset each child by 70ms
      delayChildren: 0.1,
      staggerDirection: -1,       // -1 reverses stagger order
    }
  }
}

const child = {
  hidden: { opacity: 0, y: 20 },
  show:   { opacity: 1, y: 0 }
}

// Child inherits "hidden" → "show" transition from parent:
<motion.ul variants={parent} initial="hidden" animate="show">
  <motion.li variants={child} />  {/* no initial/animate needed */}
  <motion.li variants={child} />
</motion.ul>
```

**Opt out of propagation:**
```tsx
<motion.div inherit={false} />  // severs connection to parent variant tree
```

**Dynamic variants (custom prop):**
```tsx
const item = {
  visible: (i: number) => ({
    opacity: 1,
    transition: { delay: i * 0.1 }
  })
}
<motion.li custom={index} variants={item} animate="visible" />
```

---

## ⑤ AnimatePresence — Lifecycle Internals

When a direct child is removed from the tree, `AnimatePresence`:
1. Clones the exiting element and holds it in DOM
2. Fires `exit` animation
3. Listens for `onAnimationComplete`
4. Permanently removes the node

**Critical requirements:**
- Animated child must be a **direct child** of `AnimatePresence`
- Child must have a stable, **unique `key`**
- Child must define an `exit` prop

**Mode internals:**

| Mode | Internal behaviour |
|------|--------------------|
| `sync` | Entering mounts immediately alongside exiting element |
| `wait` | Entering defers its mount until `onAnimationComplete` fires on exiting element |
| `popLayout` | Exiting element gets `position: absolute` injected, freeing layout space instantly |

**`usePresence` — manual control over unmount:**
```tsx
function FancyItem() {
  const [isPresent, safeToRemove] = usePresence()

  useEffect(() => {
    if (!isPresent) {
      // Run your own async cleanup — disable buttons, log analytics, etc.
      const id = setTimeout(safeToRemove, 600)
      return () => clearTimeout(id)
    }
  }, [isPresent])

  return <motion.div animate={isPresent ? "visible" : "hidden"} variants={...} />
}
```

**`useIsPresent` — lightweight boolean:**
```tsx
const isPresent = useIsPresent()
// Returns false during exit phase — useful for disabling interactions
```

---

## ⑥ MotionValues — Reactive Primitives

MotionValues are signal-like observables that exist **outside** React's state machine. They track both value and velocity, update per animation frame, and mutate the DOM directly via refs.

```
useMotionValue(0)         → creates a MotionValue
.set(100)                 → instant update (resets momentum)
.jump(100)                → alias for .set, explicitly stops physics
.get()                    → read current value synchronously
.getVelocity()            → read current velocity (units/sec)
```

### Pipeline composition

```tsx
// Drag x → spring smooth → parallax y → background colour → shadow string
const x     = useMotionValue(0)
const xSmooth = useSpring(x, { stiffness: 120, damping: 30 })
const y     = useTransform(xSmooth, [-300, 300], ["-20%", "20%"])
const bg    = useTransform(xSmooth, [-300, 0, 300], ["#f00", "#fff", "#00f"])
const shadow = useMotionTemplate`0px 4px ${xSmooth}px rgba(0,0,0,0.3)`

<motion.div style={{ x, y, backgroundColor: bg, boxShadow: shadow }} drag="x" />
```

### useTransform — full config

```tsx
// Map input range → output range (must be same length, monotonic input)
const output = useTransform(input, [0, 0.5, 1], [0, 100, 0])

// Options:
useTransform(input, [0, 1], [0, 100], {
  clamp: false,     // allow extrapolation beyond bounds (default: true)
  ease: [easeIn],   // easing per segment (length = inputRange.length - 1)
  mixer: customFn,  // custom interpolation (e.g. Flubber for SVG morphing)
})

// Function form — arbitrary transform:
const doubled = useTransform(x, v => v * 2)

// Multi-output from single input:
const { opacity, scale } = useTransform(progress, [0, 1], [
  { opacity: 0, scale: 0.8 },
  { opacity: 1, scale: 1 }
])
```

### useMotionValueEvent — lifecycle-aware listener

```tsx
// ✅ Correct — auto-cleans up on unmount, no stale closures
useMotionValueEvent(scrollY, "change", (latest) => {
  setHeaderVisible(latest < 100)
})

// Events: "change" | "animationStart" | "animationComplete" | "animationCancel"

// ❌ Wrong — useEffect doesn't track MV updates (they don't trigger renders)
useEffect(() => {
  scrollY.onChange(v => setHeaderVisible(v < 100))  // leaks listener
}, [])
```

---

## ⑦ useScroll — Engine & Offset Reference

```tsx
// Page scroll:
const { scrollY, scrollYProgress, scrollX, scrollXProgress } = useScroll()

// Element scroll (track element through viewport):
const { scrollYProgress } = useScroll({
  target: ref,
  offset: ["start end", "end start"],   // [enter viewport, exit viewport]
  // layoutEffect: false                // use effect instead (RSC compat)
})

// Container scroll (scrollable div, not window):
const { scrollYProgress } = useScroll({ container: scrollContainerRef })
```

**Offset pair syntax:** `["<element-edge> <viewport-edge>", ...]`
```
"start end"    → element's top hits viewport's bottom   (entering)
"end start"    → element's bottom hits viewport's top   (exiting)
"start start"  → element's top hits viewport's top      (pinning)
"end end"      → element's bottom hits viewport's bottom
"center center"→ element centered in viewport

Common pairs:
["start end", "end start"]   → full traversal (parallax)
["start start", "end end"]   → element pins top to bottom (section progress)
["start end", "start start"] → enters from bottom to top of viewport
```

---

## ⑧ useAnimate — Imperative Sequences

Two sizes: **Hybrid (17kb)** — full springs, variants, transforms | **Mini (2.3kb)** — WAAPI only, no springs.

```tsx
const [scope, animate] = useAnimate()

// Sequence (awaitable):
const handleExit = async () => {
  await animate("li", { opacity: 0, x: -10 }, { delay: stagger(0.05) })
  await animate(scope.current, { height: 0, opacity: 0 })
  onRemove()
}

// Target types:
animate(scope.current, ...)       // DOM element (from ref)
animate("li", ...)                // CSS selector (scoped to scope)
animate(motionValue, 100, ...)    // MotionValue

// Stagger utility:
stagger(0.05)                     // 50ms between each element
stagger(0.05, { from: "center" }) // from center outward
stagger(0.05, { from: "last" })   // reverse
stagger(0.05, { ease: "easeOut" })

// Controls:
const controls = animate(...)
controls.pause()
controls.play()
controls.cancel()
controls.speed = 2               // 2x playback
await controls                   // awaitable promise
```

---

## ⑨ Layout Animations — FLIP Internals

Motion uses **FLIP** (First, Last, Invert, Play):
1. **First** — records element's bounding box before re-render
2. **Last** — records bounding box after re-render
3. **Invert** — applies CSS transform to snap back to "First" position
4. **Play** — animates transform to zero (perceived as smooth transition)

```tsx
<motion.div layout />              // position + size
<motion.div layout="position" />  // position only (no scale correction needed)
<motion.div layout="size" />      // size only
<motion.div layout="preserve-aspect" /> // resize, maintain aspect ratio
```

**Cross-component shared elements:**
```tsx
// layoutId creates a "bridge" — Motion morphs between the two instances
<motion.div layoutId="card-1" />   // in list
<motion.div layoutId="card-1" />   // in modal — same layoutId = shared transition
```

**LayoutGroup** — sync layout calculations across unrelated component trees:
```tsx
<LayoutGroup id="sidebar-layout">
  <Sidebar />      {/* expanding this... }
  <MainContent />  {/* ...triggers layout animation here too */}
</LayoutGroup>
```

**Scale distortion fixes:**
```tsx
// Animating parent scale distorts children — apply layout to children for auto-correction:
<motion.div layout style={{ borderRadius: 16 }}>  {/* borderRadius must be in style/animate for auto-correction */}
  <motion.img layout="position" />
</motion.div>

// Scrollable containers: add layoutScroll
<motion.div layoutScroll style={{ overflow: "auto" }}>
  <motion.div layout />
</motion.div>

// Fixed position elements: add layoutRoot
<motion.div layoutRoot style={{ position: "fixed" }}>
  <motion.div layout />
</motion.div>
```

---

## ⑩ Drag — Full API

```tsx
<motion.div
  drag                              // true | "x" | "y"
  dragConstraints={ref}             // ref to container OR { top, left, right, bottom }
  dragElastic={0.2}                 // 0=rigid wall, 1=fully elastic. Per-side: { top: 0.1, bottom: 0 }
  dragMomentum={true}               // inertia on release
  dragSnapToOrigin={false}          // spring back to origin on release
  dragDirectionLock={false}         // lock to first detected axis
  dragTransition={{                 // tune inertia release
    bounceStiffness: 600,
    bounceDamping: 20,
    power: 0.8,
    timeConstant: 700,
    modifyTarget: t => Math.round(t / 50) * 50  // snap to grid
  }}
  onDrag={(event, info) => {}}      // info: { point, delta, offset, velocity }
  onDragStart={(event, info) => {}}
  onDragEnd={(event, info) => {
    // info.offset = distance from origin
    // info.velocity = speed at release
  }}
/>
```

**useDragControls — detached handle:**
```tsx
const controls = useDragControls()

// Handle element (different from draggable):
<div
  onPointerDown={e => controls.start(e, { snapToCursor: true })}
  style={{ touchAction: "none" }}  // REQUIRED for touch screens
>
  ⠿ Handle
</div>

// Draggable target:
<motion.div drag dragControls={controls} dragListener={false}>
  Content
</motion.div>
```

---

## ⑪ Bundle Optimization

### Standard: 34kb (uncompressed)
```tsx
import { motion } from "motion/react"
// Fine for most apps — includes full declarative API + gestures + layout
```

### LazyMotion: 4.6kb base + deferred features
```tsx
import { LazyMotion, domAnimation, m } from "motion/react"

// Async load (best — loads after FCP):
const loadFeatures = () => import("./features").then(r => r.default)
// features.ts: export { domMax as default } from "motion/react"

<LazyMotion features={loadFeatures} strict>
  {/* Use <m> instead of <motion> — same API */}
  <m.div animate={{ x: 100 }} />
</LazyMotion>

// strict prop → throws at runtime if <motion> is found inside tree
// (prevents accidental full bundle re-inclusion)
```

| Bundle | Size | Includes |
|--------|------|---------|
| `domAnimation` | +15kb | Animations, variants, exit, tap/hover |
| `domMax` | +25kb | Above + pan/drag + FLIP layout |

### Imperative mini (2.3kb) — maximum tree-shaking
```tsx
// Fully tree-shakeable — import only what you use
import { animate, stagger } from "motion/react"

animate(".card", { opacity: 1, y: 0 }, { delay: stagger(0.05) })
// WAAPI only — no spring physics, no MotionValues
```

### Decision tree
```
Need layout animations or drag?   → domMax
Need gestures or exit animations? → domAnimation
Pure CSS-animatable values only?  → Mini animate() — 2.3kb
Full declarative API, small team? → Standard motion — simplest DX
```

---

## ⑫ Accessibility Architecture

```tsx
// Global — MotionConfig intercepts ALL animations:
<MotionConfig reducedMotion="user">  {/* "user" | "always" | "never" */}
  <App />
</MotionConfig>

// What reducedMotion="user" does:
// ✓ Disables: x, y, scale, rotate, skew, layout animations
// ✓ Preserves: opacity, color, backgroundColor (context without motion)

// Granular per-component:
const shouldReduce = useReducedMotion()  // reactive boolean

// 1. Swap translate for fade:
animate={shouldReduce ? { opacity: 1 } : { opacity: 1, y: 0 }}

// 2. Neutralize scroll-linked parallax (critical — causes vestibular nausea):
const rawY = useTransform(scrollYProgress, [0, 1], ["-20%", "20%"])
const y = shouldReduce ? 0 : rawY
<motion.div style={{ y }} />

// 3. Suppress video autoplay:
<video autoPlay={!shouldReduce} loop muted />
```

---

## ⑬ Tailwind Integration

**Rule:** Tailwind owns static styling. Motion owns all dynamic transitions. Never mix.

```tsx
// ❌ CSS engine + JS engine fight — element stutters:
<motion.div className="transition-transform duration-300" whileHover={{ scale: 1.05 }} />

// ✅ Motion owns everything:
<motion.div whileHover={{ scale: 1.05 }} transition={{ type: "spring" }} />
```

**Responsive animations via CSS custom properties:**
```tsx
// Tailwind sets the var at each breakpoint — no JS resize listener needed:
<motion.div
  className="[--slide-y:16px] md:[--slide-y:40px] lg:[--slide-y:80px]"
  initial={{ opacity: 0, y: "var(--slide-y)" }}
  whileInView={{ opacity: 1, y: 0 }}
  viewport={{ once: true }}
/>
```

**Animating CSS vars to drive multiple children:**
```tsx
<motion.ul
  animate={{ "--rotation": "360deg" }}
  transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
>
  {items.map(i => <li style={{ transform: "rotate(var(--rotation))" }} />)}
</motion.ul>
// Note: CSS var animation always triggers paint. For per-frame perf, use useMotionTemplate instead.
```
