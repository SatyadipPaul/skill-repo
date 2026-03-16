# Advanced Patterns & Recipes

## 1. Orchestrated multi-step sequence

Combine `useAnimate` with async/await for complex choreography:

```tsx
import { useAnimate, stagger } from "motion/react"

function IntroAnimation() {
  const [scope, animate] = useAnimate()

  useEffect(() => {
    const sequence = async () => {
      // 1. Fade in container
      await animate(scope.current, { opacity: 1 }, { duration: 0.3 })
      // 2. Stagger in list items
      await animate("li", { opacity: 1, x: 0 }, { delay: stagger(0.06), duration: 0.4 })
      // 3. Highlight the first item
      await animate("li:first-child", { backgroundColor: "#f0f9ff" }, { duration: 0.2 })
      // 4. Pulse the CTA
      animate("button", { scale: [1, 1.05, 1] }, { repeat: 2, duration: 0.4 })
    }
    sequence()
  }, [])

  return (
    <div ref={scope} style={{ opacity: 0 }}>
      <ul>
        {items.map(i => <li key={i} style={{ opacity: 0, x: -20 }}>{i}</li>)}
      </ul>
      <button>Get started</button>
    </div>
  )
}
```

---

## 2. Scroll-velocity skew (Netflix/Stripe style)

```tsx
import { useScroll, useVelocity, useTransform, useSpring } from "motion/react"

function VelocitySection({ children }) {
  const { scrollY } = useScroll()
  const scrollVelocity = useVelocity(scrollY)
  const skewRaw  = useTransform(scrollVelocity, [-3000, 0, 3000], [-15, 0, 15])
  const skewX    = useSpring(skewRaw, { stiffness: 300, damping: 50 })

  return <motion.div style={{ skewX }}>{children}</motion.div>
}
```

---

## 3. Magnetic button (cursor attraction)

```tsx
import { useMotionValue, useSpring, motion } from "motion/react"
import { useRef } from "react"

function MagneticButton({ children }) {
  const ref = useRef<HTMLButtonElement>(null)
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, { stiffness: 150, damping: 15, mass: 0.1 })
  const sy = useSpring(y, { stiffness: 150, damping: 15, mass: 0.1 })

  const handleMouseMove = (e: React.MouseEvent) => {
    const rect = ref.current!.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    x.set((e.clientX - cx) * 0.4)
    y.set((e.clientY - cy) * 0.4)
  }

  return (
    <motion.button
      ref={ref}
      style={{ x: sx, y: sy }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => { x.set(0); y.set(0) }}
    >
      {children}
    </motion.button>
  )
}
```

---

## 4. Pinned horizontal scroll

Convert vertical scroll to horizontal translation — "sticky lane" pattern.

```tsx
function HorizontalScroll({ items }) {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"]
  })
  const x = useTransform(scrollYProgress, [0, 1], ["0%", `${-(items.length - 1) * 100}vw`])

  return (
    <section ref={ref} style={{ height: `${items.length * 100}vh` }}>
      <div className="sticky top-0 h-screen overflow-hidden">
        <motion.div className="flex h-full" style={{ x, width: `${items.length * 100}vw` }}>
          {items.map(item => (
            <div key={item.id} className="w-screen h-screen flex-shrink-0">
              {item.content}
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  )
}
```

---

## 5. Interruptible counter (MotionValue → DOM)

Direct DOM update without React re-renders:

```tsx
import { useMotionValue, useTransform, animate, motion } from "motion/react"
import { useEffect } from "react"

function AnimatedCounter({ target }: { target: number }) {
  const count = useMotionValue(0)
  const rounded = useTransform(count, Math.round)

  useEffect(() => {
    const controls = animate(count, target, {
      duration: 1.5,
      ease: [0.16, 1, 0.3, 1],  // expo out
    })
    return controls.stop  // cancel on unmount or target change
  }, [target])

  return <motion.span>{rounded}</motion.span>
}
```

---

## 6. useMotionValueEvent patterns

```tsx
// Scroll-aware header (state update only when threshold crossed — not every frame)
useMotionValueEvent(scrollY, "change", (v) => {
  if (v > 80 && !isScrolled) setIsScrolled(true)
  if (v <= 80 && isScrolled)  setIsScrolled(false)
})

// Log animation lifecycle:
useMotionValueEvent(x, "animationStart", () => console.log("started"))
useMotionValueEvent(x, "animationComplete", () => onComplete())
useMotionValueEvent(x, "animationCancel", () => console.log("interrupted"))
```

---

## 7. SVG path morphing with useTransform + Flubber

```tsx
import { interpolate } from "flubber"  // npm install flubber

const paths = { circle: "M 50,50 m -25,0 a 25,25...", star: "M 50,10 L 61,35..." }
const progress = useMotionValue(0)

const d = useTransform(progress, [0, 1], [paths.circle, paths.star], {
  mixer: (a, b) => interpolate(a, b, { maxSegmentLength: 2 })
})

<motion.svg><motion.path d={d} /></motion.svg>

// Trigger morph:
animate(progress, 1, { duration: 0.6, ease: "easeInOut" })
```

---

## 8. Variant with `when` — backdrop before dialog

```tsx
const overlay = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      when: "beforeChildren",   // fully fades in BEFORE children start
      duration: 0.2
    }
  },
  exit: {
    opacity: 0,
    transition: { when: "afterChildren" }  // children exit FIRST, then overlay fades
  }
}

const dialog = {
  hidden: { scale: 0.94, opacity: 0, y: 12 },
  visible: { scale: 1, opacity: 1, y: 0, transition: { type: "spring", stiffness: 380, damping: 30 } },
  exit:    { scale: 0.94, opacity: 0, y: 12 }
}

<AnimatePresence>
  {open && (
    <motion.div variants={overlay} initial="hidden" animate="visible" exit="exit">
      <motion.div variants={dialog}>{children}</motion.div>
    </motion.div>
  )}
</AnimatePresence>
```

---

## 9. Scroll-linked CSS variable (drive Tailwind children)

```tsx
// Drives multiple children without MotionValue on each one
const { scrollYProgress } = useScroll()

useMotionValueEvent(scrollYProgress, "change", (v) => {
  document.documentElement.style.setProperty("--scroll", String(v))
})

// In CSS / Tailwind arbitrary:
// style={{ opacity: "calc(1 - var(--scroll))" }}
```

---

## 10. Programmatic layout animation trigger

```tsx
// Force a layout recalculation from outside the component
import { flushSync } from "react-dom"

const addItem = () => {
  flushSync(() => setItems(prev => [...prev, newItem]))
  // After flushSync, Motion has already measured the new layout
}
```

---

## Performance Checklist

- [ ] Animating `x`/`y`/`scale`/`opacity` (not `width`/`height`/`top`/`left`)
- [ ] Using `MotionValues` for per-frame updates (not `useState`)
- [ ] `motion.create()` called outside render functions
- [ ] Removed Tailwind `transition-*` classes from animated elements
- [ ] `viewport={{ once: true }}` on scroll reveals that don't need to re-trigger
- [ ] `layout="position"` instead of `layout` when only position changes
- [ ] `LazyMotion` in place if bundle size matters
- [ ] `<MotionConfig reducedMotion="user">` at app root
- [ ] `useMotionValueEvent` instead of `useEffect` for MotionValue subscriptions
- [ ] `initial={false}` on `AnimatePresence` if elements are always mounted on load
