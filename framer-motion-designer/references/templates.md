# Full Component Templates

## Template 1 — Animated Feature Grid

A responsive grid where each card staggered-reveals on scroll.

```tsx
import { motion } from "motion/react"

const features = [
  { icon: "⚡", title: "Fast", desc: "Optimised for 120fps" },
  { icon: "🎨", title: "Beautiful", desc: "Pixel-perfect rendering" },
  { icon: "♿", title: "Accessible", desc: "Respects reduced motion" },
]

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1 } }
}
const card = {
  hidden: { opacity: 0, y: 32 },
  show:   { opacity: 1, y: 0, transition: { type: "spring", stiffness: 260, damping: 20 } }
}

export function FeatureGrid() {
  return (
    <motion.div
      className="grid grid-cols-1 md:grid-cols-3 gap-6"
      variants={container}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.2 }}
    >
      {features.map(f => (
        <motion.div
          key={f.title}
          variants={card}
          whileHover={{ y: -6, boxShadow: "0 20px 40px rgba(0,0,0,0.1)" }}
          transition={{ type: "spring", stiffness: 300, damping: 20 }}
          className="bg-white rounded-2xl p-6 border"
        >
          <div className="text-3xl mb-3">{f.icon}</div>
          <h3 className="font-semibold text-lg">{f.title}</h3>
          <p className="text-gray-500 mt-1">{f.desc}</p>
        </motion.div>
      ))}
    </motion.div>
  )
}
```

---

## Template 2 — Notification Toast System

Full-featured toast with swipe-to-dismiss, stacked layout, and auto-dismiss.

```tsx
import { useState, useCallback } from "react"
import { motion, AnimatePresence } from "motion/react"

type Toast = { id: number; message: string; type: "info" | "success" | "error" }

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const add = useCallback((message: string, type: Toast["type"] = "info") => {
    const id = Date.now()
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => remove(id), 4000)
  }, [])
  const remove = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])
  return { toasts, add, remove }
}

const colours = { info: "bg-white", success: "bg-green-50", error: "bg-red-50" }

export function ToastContainer({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 items-end">
      <AnimatePresence mode="sync">
        {toasts.map(toast => (
          <motion.div
            key={toast.id}
            layout
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            onDragEnd={(_, info) => { if (info.offset.x > 80) remove(toast.id) }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className={`${colours[toast.type]} rounded-xl shadow-lg px-4 py-3 min-w-64 cursor-grab`}
          >
            {toast.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
```

---

## Template 3 — Hero Section with Scroll Parallax

```tsx
import { useRef } from "react"
import { motion, useScroll, useTransform, useSpring } from "motion/react"

export function Hero() {
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] })
  const yRaw   = useTransform(scrollYProgress, [0, 1], ["0%", "40%"])
  const y      = useSpring(yRaw, { stiffness: 80, damping: 20 })
  const opacity = useTransform(scrollYProgress, [0, 0.6], [1, 0])

  return (
    <section ref={ref} className="relative h-screen overflow-hidden">
      {/* Parallax background */}
      <motion.div style={{ y }} className="absolute inset-0 -top-20">
        <img src="/hero.jpg" className="w-full h-full object-cover scale-125" alt="" />
      </motion.div>

      {/* Content fades on scroll */}
      <motion.div
        style={{ opacity }}
        className="relative z-10 flex flex-col items-center justify-center h-full text-white text-center"
      >
        <motion.h1
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut", delay: 0.1 }}
          className="text-6xl font-bold"
        >
          Hello World
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: "easeOut", delay: 0.25 }}
          className="mt-4 text-xl max-w-xl"
        >
          Subheadline here
        </motion.p>
        <motion.a
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.4 }}
          whileHover={{ scale: 1.05, y: -2 }}
          whileTap={{ scale: 0.97 }}
          href="#"
          className="mt-8 px-8 py-4 bg-white text-black rounded-full font-semibold"
        >
          Get started
        </motion.a>
      </motion.div>
    </section>
  )
}
```

---

## Template 4 — Morphing Shared Image (List → Detail)

```tsx
import { useState } from "react"
import { motion, AnimatePresence, LayoutGroup } from "motion/react"

const photos = [
  { id: 1, src: "/photo1.jpg", title: "Sunset" },
  { id: 2, src: "/photo2.jpg", title: "Forest" },
]

export function Gallery() {
  const [selected, setSelected] = useState<number | null>(null)

  return (
    <LayoutGroup>
      {/* Grid */}
      <div className="grid grid-cols-3 gap-4">
        {photos.map(photo => (
          <motion.img
            key={photo.id}
            layoutId={`photo-${photo.id}`}
            src={photo.src}
            onClick={() => setSelected(photo.id)}
            className="rounded-xl cursor-pointer w-full aspect-square object-cover"
            whileHover={{ scale: 1.03 }}
          />
        ))}
      </div>

      {/* Expanded overlay */}
      <AnimatePresence>
        {selected && (
          <>
            <motion.div
              key="backdrop"
              className="fixed inset-0 bg-black/70 z-40"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setSelected(null)}
            />
            <motion.img
              key="expanded"
              layoutId={`photo-${selected}`}
              src={photos.find(p => p.id === selected)?.src}
              className="fixed inset-0 m-auto w-[80vw] max-w-2xl rounded-2xl z-50 object-cover"
            />
          </>
        )}
      </AnimatePresence>
    </LayoutGroup>
  )
}
```

---

## Template 5 — Animated Accordion

```tsx
import { useState } from "react"
import { motion, AnimatePresence } from "motion/react"

const items = [
  { id: 1, title: "What is Motion?", body: "A production-grade animation library for React." },
  { id: 2, title: "Is it fast?", body: "Yes — animations run at up to 120fps without React re-renders." },
]

export function Accordion() {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="divide-y rounded-xl border overflow-hidden">
      {items.map(item => (
        <div key={item.id}>
          <button
            onClick={() => setOpen(open === item.id ? null : item.id)}
            className="flex justify-between w-full px-5 py-4 text-left font-medium"
          >
            {item.title}
            <motion.span
              animate={{ rotate: open === item.id ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              ↓
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {open === item.id && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: "easeInOut" }}
                className="overflow-hidden"
              >
                <p className="px-5 pb-4 text-gray-600">{item.body}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  )
}
```
