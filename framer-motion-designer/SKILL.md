---
name: framer-motion-designer
description: >
  Visual UX animation patterns using Motion for React (Framer Motion) — organized by design intent and
  feel, not by API. Use this skill when a designer or developer asks HOW something should animate, what
  animation fits a UX pattern, or wants drop-in component templates. Trigger on: "make this feel smooth",
  "add a nice transition", "animate this card", "how should a modal animate", "make the list stagger",
  "scroll reveal", "page feels janky", "add micro-interactions", "what spring should I use", "make it
  feel like iOS", "polished animation", "entrance effect", "exit animation", "feels too fast/slow/bouncy",
  "whileHover effect", "hero animation", "loading skeleton", or any request where the goal is a specific
  visual feeling or UX outcome rather than a specific API call.
---

# Motion for React — Designer Patterns Skill

**Install:** `npm install motion`
**Import:** `import { motion, AnimatePresence, MotionConfig } from "motion/react"`

---

## ① What feeling are you going for?

```
FEEL          → USE
─────────────────────────────────────────────────────────
Snappy / crisp      → spring  stiffness:500  damping:30
iOS-like / smooth   → spring  stiffness:300  damping:30
Bouncy / playful    → spring  stiffness:400  damping:10
Weighty / dramatic  → spring  stiffness:80   damping:20  mass:2
Precise / editorial → tween   ease:"easeOut"  duration:0.3
Gentle fade         → tween   ease:"easeInOut" duration:0.4
Elastic / fun       → spring  stiffness:600  damping:15  bounce:0.4
```

> **Quick rule:** Use `spring` for anything a user touches (buttons, drag, modals).
> Use `tween` for opacity, color, and background fades.

---

## ② Pattern Library

Jump to what you're building:

- [Buttons & Interactive Elements](#a-buttons--interactive-elements)
- [Cards](#b-cards)
- [Modals, Drawers & Sheets](#c-modals-drawers--sheets)
- [Lists & Grids](#d-lists--grids)
- [Page & Route Transitions](#e-page--route-transitions)
- [Scroll Reveal & Hero Sections](#f-scroll-reveal--hero-sections)
- [Parallax & Scroll-Linked](#g-parallax--scroll-linked)
- [Loading & Skeleton States](#h-loading--skeleton-states)
- [Navigation & Tabs](#i-navigation--tabs)
- [Notifications & Toasts](#j-notifications--toasts)

For advanced physics tuning → `references/feel-guide.md`
For full page templates → `references/templates.md`

---

## A. Buttons & Interactive Elements

### The essential button (use this everywhere)
```tsx
<motion.button
  whileHover={{ scale: 1.04, y: -2 }}
  whileTap={{ scale: 0.96, y: 0 }}
  transition={{ type: "spring", stiffness: 400, damping: 17 }}
  className="px-6 py-3 bg-indigo-600 text-white rounded-xl"
>
  Click me
</motion.button>
```

### Soft / ghost button (editorial feel)
```tsx
<motion.button
  whileHover={{ backgroundColor: "rgba(0,0,0,0.05)", x: 2 }}
  whileTap={{ scale: 0.98 }}
  transition={{ duration: 0.15 }}
/>
```

### Icon button (spin + color)
```tsx
<motion.button
  whileHover={{ rotate: 15, scale: 1.15, color: "#6366f1" }}
  whileTap={{ scale: 0.85, rotate: 0 }}
  transition={{ type: "spring", stiffness: 500, damping: 15 }}
/>
```

### Toggle / checkbox (morph)
```tsx
// The checkmark appears with a spring pop
<motion.div
  animate={{
    scale: checked ? 1 : 0,
    opacity: checked ? 1 : 0,
    rotate: checked ? 0 : -45,
  }}
  transition={{ type: "spring", stiffness: 500, damping: 25 }}
/>
```

### CTA button with glow pulse
```tsx
<motion.button
  whileHover={{ scale: 1.05 }}
  whileTap={{ scale: 0.97 }}
  animate={{ boxShadow: ["0 0 0px #6366f1", "0 0 24px #6366f1", "0 0 0px #6366f1"] }}
  transition={{ boxShadow: { repeat: Infinity, duration: 2 } }}
/>
```

> **Remove Tailwind `transition-*` classes** from any element Motion animates — the two engines conflict.

---

## B. Cards

### Lift on hover (most versatile)
```tsx
<motion.div
  whileHover={{ y: -6, boxShadow: "0 20px 40px rgba(0,0,0,0.12)" }}
  transition={{ type: "spring", stiffness: 300, damping: 20 }}
  className="rounded-2xl bg-white p-6"
/>
```

### 3D tilt (premium feel — add `perspective` to parent)
```tsx
// Parent: style={{ perspective: 1000 }}
<motion.div
  whileHover={{ rotateX: -6, rotateY: 8, scale: 1.02 }}
  whileTap={{ scale: 0.98 }}
  transition={{ type: "spring", stiffness: 300, damping: 25 }}
  style={{ transformStyle: "preserve-3d" }}
/>
```

### Expand on click (accordion card)
```tsx
<motion.div
  layout                           // animates the height change
  initial={{ borderRadius: 16 }}
  className="overflow-hidden"
>
  <div onClick={() => setOpen(!open)}>Header</div>
  {open && (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      Body content
    </motion.div>
  )}
</motion.div>
```

### Swipe-to-dismiss card
```tsx
<motion.div
  drag="x"
  dragConstraints={{ left: 0, right: 0 }}
  dragElastic={0.8}
  onDragEnd={(_, info) => {
    if (Math.abs(info.offset.x) > 120) onDismiss()
  }}
  animate={{ x: 0, opacity: 1 }}
  exit={{ x: direction * 500, opacity: 0, transition: { duration: 0.25 } }}
  whileDrag={{ scale: 1.03, cursor: "grabbing" }}
/>
```

---

## C. Modals, Drawers & Sheets

**Decision tree — which pattern to use:**
```
Content replaces other content?     → mode="wait"   (tab swap, wizard steps)
Content appears over other content? → mode="sync"   (modal, drawer)
Item removed from a list?          → mode="popLayout" (list deletion)
```

### Modal with backdrop
```tsx
<AnimatePresence>
  {isOpen && (
    <>
      <motion.div                            // backdrop
        key="backdrop"
        className="fixed inset-0 bg-black/40 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div                            // dialog
        key="modal"
        className="fixed inset-0 m-auto w-full max-w-md h-fit bg-white rounded-2xl p-8 shadow-2xl"
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1,    y: 0  }}
        exit={{    opacity: 0, scale: 0.94, y: 16 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
      />
    </>
  )}
</AnimatePresence>
```

### Right drawer
```tsx
<motion.aside
  initial={{ x: "100%" }}
  animate={{ x: 0 }}
  exit={{ x: "100%" }}
  transition={{ type: "spring", stiffness: 300, damping: 32 }}
  className="fixed right-0 top-0 h-full w-80 bg-white shadow-2xl z-50"
/>
```

### Bottom sheet (mobile) with drag-to-close
```tsx
<motion.div
  initial={{ y: "100%" }}
  animate={{ y: 0 }}
  exit={{ y: "100%" }}
  transition={{ type: "spring", stiffness: 400, damping: 40 }}
  drag="y"
  dragConstraints={{ top: 0 }}
  dragElastic={0.1}
  onDragEnd={(_, info) => { if (info.offset.y > 80) onClose() }}
  className="fixed bottom-0 inset-x-0 bg-white rounded-t-2xl p-6 z-50"
>
  <div className="w-10 h-1 bg-gray-300 rounded-full mx-auto mb-4" /> {/* handle */}
  {children}
</motion.div>
```

### Popover / tooltip (scale from origin)
```tsx
<motion.div
  initial={{ opacity: 0, scale: 0.9, y: 4 }}
  animate={{ opacity: 1, scale: 1,   y: 0 }}
  exit={{    opacity: 0, scale: 0.9, y: 4 }}
  transition={{ type: "spring", stiffness: 500, damping: 28 }}
  style={{ transformOrigin: "top center" }}
  className="absolute top-full mt-2 bg-white shadow-xl rounded-xl p-4"
/>
```

---

## D. Lists & Grids

### Staggered entrance (hero / feature grids)
```tsx
const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.07, delayChildren: 0.1 }
  }
}
const item = {
  hidden: { opacity: 0, y: 20 },
  show:   { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 24 } }
}

<motion.ul variants={container} initial="hidden" animate="show">
  {items.map(i => (
    <motion.li key={i.id} variants={item}>{i.content}</motion.li>
  ))}
</motion.ul>
```

### Live list — add, remove, reorder
```tsx
// Items animate in/out AND remaining items smoothly shift position
<AnimatePresence mode="popLayout">
  {items.map(item => (
    <motion.div
      key={item.id}
      layout                                        // smooth repositioning
      initial={{ opacity: 0, scale: 0.9, height: 0 }}
      animate={{ opacity: 1, scale: 1, height: "auto" }}
      exit={{    opacity: 0, scale: 0.9, height: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
    />
  ))}
</AnimatePresence>
```

### Drag-to-sort list
```tsx
import { Reorder } from "motion/react"

<Reorder.Group axis="y" values={items} onReorder={setItems}>
  {items.map(item => (
    <Reorder.Item
      key={item}
      value={item}
      whileDrag={{ scale: 1.03, boxShadow: "0 8px 24px rgba(0,0,0,0.15)", zIndex: 1 }}
    >
      {item}
    </Reorder.Item>
  ))}
</Reorder.Group>
```

### Scroll-triggered stagger (feed / blog list)
```tsx
// Each item reveals itself as it enters the viewport
{items.map((item, i) => (
  <motion.article
    key={item.id}
    initial={{ opacity: 0, y: 32 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: "-60px" }}
    transition={{ duration: 0.45, ease: "easeOut", delay: i * 0.05 }}
  />
))}
```

---

## E. Page & Route Transitions

**Decision tree:**
```
Tabs / wizard steps (replace content) → AnimatePresence mode="wait" + fade/slide
Full page route change               → AnimatePresence mode="wait" on <Routes>
Shared element between pages         → layoutId (morphs the element itself)
Next.js App Router                   → AnimateView (View Transitions API)
```

### React Router — slide transition
```tsx
<AnimatePresence mode="wait">
  <Routes location={location} key={location.pathname}>
    <Route path="*" element={<PageWrapper />} />
  </Routes>
</AnimatePresence>

function PageWrapper({ children }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{    opacity: 0, x: -20 }}
      transition={{ duration: 0.22, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  )
}
```

### Sliding tab / wizard (content swap)
```tsx
// Slide direction based on which tab is active
const direction = newIndex > oldIndex ? 1 : -1

<AnimatePresence mode="wait" custom={direction}>
  <motion.div
    key={activeTab}
    custom={direction}
    initial={d => ({ opacity: 0, x: d * 40 })}
    animate={{ opacity: 1, x: 0 }}
    exit={d =>  ({ opacity: 0, x: d * -40 })}
    transition={{ duration: 0.22 }}
  />
</AnimatePresence>
```

### Sliding tab indicator (underline / pill)
```tsx
// Only the indicator moves — content stays put
{tabs.map(tab => (
  <button key={tab} onClick={() => setActive(tab)} className="relative px-4 py-2">
    {tab}
    {active === tab && (
      <motion.div
        layoutId="tab-indicator"
        className="absolute inset-x-0 bottom-0 h-0.5 bg-indigo-500"
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
      />
    )}
  </button>
))}
```

---

## F. Scroll Reveal & Hero Sections

### Single element reveal (use everywhere)
```tsx
<motion.div
  initial={{ opacity: 0, y: 40 }}
  whileInView={{ opacity: 1, y: 0 }}
  viewport={{ once: true }}
  transition={{ duration: 0.5, ease: "easeOut" }}
/>
```

### Hero text — staggered word reveal
```tsx
const words = "Build beautiful things".split(" ")

<motion.h1
  variants={{ show: { transition: { staggerChildren: 0.1 } } }}
  initial="hidden"
  animate="show"
>
  {words.map((word, i) => (
    <motion.span
      key={i}
      variants={{
        hidden: { opacity: 0, y: 20, filter: "blur(4px)" },
        show:   { opacity: 1, y: 0,  filter: "blur(0px)" }
      }}
      transition={{ duration: 0.5 }}
      style={{ display: "inline-block", marginRight: "0.3em" }}
    />
  ))}
</motion.h1>
```

### Section reveal — image left, text right
```tsx
// Both children animate from their own direction
<motion.section
  variants={{ hidden: {}, show: { transition: { staggerChildren: 0.15 } } }}
  initial="hidden"
  whileInView="show"
  viewport={{ once: true, amount: 0.3 }}
>
  <motion.img
    variants={{ hidden: { opacity: 0, x: -40 }, show: { opacity: 1, x: 0 } }}
    transition={{ duration: 0.6, ease: "easeOut" }}
  />
  <motion.div
    variants={{ hidden: { opacity: 0, x: 40 }, show: { opacity: 1, x: 0 } }}
    transition={{ duration: 0.6, ease: "easeOut" }}
  >
    <h2>...</h2>
    <p>...</p>
  </motion.div>
</motion.section>
```

### Viewport options cheatsheet
```
once: true         → animate only once, stay visible after
amount: 0.2        → trigger when 20% visible (or "some" | "all")
margin: "-100px"   → trigger 100px BEFORE element enters viewport
```

---

## G. Parallax & Scroll-Linked

### Scroll progress bar (site-wide)
```tsx
import { useScroll } from "motion/react"
const { scrollYProgress } = useScroll()

<motion.div
  style={{ scaleX: scrollYProgress, transformOrigin: "left" }}
  className="fixed top-0 inset-x-0 h-1 bg-indigo-500 z-50"
/>
```

### Parallax image (moves slower than scroll)
```tsx
function ParallaxImage({ src }) {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"]
  })
  const y = useTransform(scrollYProgress, [0, 1], ["-15%", "15%"])
  return (
    <div ref={ref} className="overflow-hidden rounded-2xl">
      <motion.img src={src} style={{ y, scale: 1.3 }} className="w-full" />
    </div>
  )
}
```

### Hero fade-out on scroll
```tsx
const { scrollY } = useScroll()
const opacity = useTransform(scrollY, [0, 300], [1, 0])
const scale   = useTransform(scrollY, [0, 300], [1, 0.95])

<motion.section style={{ opacity, scale }} className="sticky top-0 h-screen">
  Hero content
</motion.section>
```

### Horizontal scroll gallery
```tsx
function HorizontalGallery({ items }) {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref })
  const x = useTransform(scrollYProgress, [0, 1], ["0%", "-80%"])
  return (
    <section ref={ref} style={{ height: `${items.length * 100}vh` }}>
      <div className="sticky top-0 h-screen overflow-hidden">
        <motion.div style={{ x }} className="flex gap-8 w-max">
          {items.map(i => <Card key={i.id} {...i} />)}
        </motion.div>
      </div>
    </section>
  )
}
```

---

## H. Loading & Skeleton States

### Pulse skeleton (dead simple)
```tsx
<motion.div
  className="h-4 rounded-full bg-gray-200"
  animate={{ opacity: [0.5, 1, 0.5] }}
  transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
/>
```

### Shimmer skeleton
```tsx
<div className="relative overflow-hidden rounded-xl bg-gray-100">
  <motion.div
    className="absolute inset-0"
    style={{
      background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.7) 50%, transparent 100%)",
      backgroundSize: "200% 100%",
    }}
    animate={{ backgroundPosition: ["-100% 0", "200% 0"] }}
    transition={{ repeat: Infinity, duration: 1.4, ease: "linear" }}
  />
</div>
```

### Skeleton → content crossfade
```tsx
<AnimatePresence mode="wait">
  {isLoading ? (
    <motion.div key="skeleton" exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <SkeletonLayout />
    </motion.div>
  ) : (
    <motion.div key="content" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      <RealContent />
    </motion.div>
  )}
</AnimatePresence>
```

### Button loading state
```tsx
<motion.button
  animate={isLoading ? { width: 48 } : { width: "auto" }}
  transition={{ type: "spring", stiffness: 300, damping: 25 }}
  layout
>
  <AnimatePresence mode="wait">
    {isLoading ? (
      <motion.span key="spinner" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        ⟳
      </motion.span>
    ) : (
      <motion.span key="label" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
        Submit
      </motion.span>
    )}
  </AnimatePresence>
</motion.button>
```

---

## I. Navigation & Tabs

### Animated sidebar nav (active item indicator)
```tsx
{navItems.map(item => (
  <a key={item.href} href={item.href} className="relative px-3 py-2 flex items-center">
    {active === item.href && (
      <motion.div
        layoutId="nav-active"
        className="absolute inset-0 bg-indigo-50 rounded-lg"
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
      />
    )}
    <span className="relative z-10">{item.label}</span>
  </a>
))}
```

### Animated accordion
```tsx
function Accordion({ title, children }) {
  const [open, setOpen] = useState(false)
  return (
    <motion.div layout className="border-b overflow-hidden">
      <button onClick={() => setOpen(!open)} className="flex justify-between w-full py-4">
        {title}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          ↓
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
          >
            <div className="pb-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
```

---

## J. Notifications & Toasts

### Toast stack (enter from bottom, dismiss on swipe)
```tsx
<div className="fixed bottom-4 right-4 flex flex-col gap-2">
  <AnimatePresence mode="sync">
    {toasts.map(toast => (
      <motion.div
        key={toast.id}
        layout
        initial={{ opacity: 0, y: 16, scale: 0.95 }}
        animate={{ opacity: 1, y: 0,  scale: 1 }}
        exit={{    opacity: 0, y: -8, scale: 0.95, transition: { duration: 0.15 } }}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        onDragEnd={(_, info) => { if (info.offset.x > 80) dismiss(toast.id) }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        className="bg-white rounded-xl shadow-lg px-4 py-3 min-w-72"
      >
        {toast.message}
      </motion.div>
    ))}
  </AnimatePresence>
</div>
```

### Alert banner (slide in from top)
```tsx
<AnimatePresence>
  {show && (
    <motion.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
      className="overflow-hidden bg-amber-50 border-b border-amber-200"
    >
      <div className="px-4 py-3">{message}</div>
    </motion.div>
  )}
</AnimatePresence>
```

---

## ③ Global Config (put at app root)

```tsx
// Set defaults once — all motion components inherit
<MotionConfig
  transition={{ type: "spring", stiffness: 300, damping: 28 }}
  reducedMotion="user"    // respects OS accessibility preference
>
  <App />
</MotionConfig>
```
