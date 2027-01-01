import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { clamp, useEnabled, useReducedMotion, type AnticProps } from '../../core'

interface TossableToast {
  id: string | number
  title: ReactNode
  body?: ReactNode
  /** Colour of the badge and edge. */
  color?: string
  /** A character or icon for the badge. */
  icon?: ReactNode
}

export interface ToastTossDismissProps extends AnticProps {
  /** The toasts to show, oldest first. */
  toasts: TossableToast[]
  /** Take this toast out of your list. Called once it has left the screen. */
  onDismiss: (id: string | number) => void
  /** The page or card the toasts sit over. Its edges are what they bounce off. */
  children?: ReactNode
  /** Corner they stack up in. Default `'bottom-right'`. */
  place?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  /** Pin to the window instead of the wrapped element. */
  fixed?: boolean
  /** Colour of the card. */
  background?: string
  /** Text colour. */
  textColor?: string
  /** Width of a toast in px. Default 290. */
  width?: number
  /** Speed in px/s a throw needs to get away. Slower ones bounce back. Default 600. */
  escapeSpeed?: number
  className?: string
  style?: CSSProperties
}

interface Card {
  id: string | number
  el: HTMLElement
  /** Layout position, to glide when the stack closes up. */
  t: number
  x: number
  y: number
  vx: number
  vy: number
  a: number
  va: number
  mode: 'home' | 'held' | 'loose' | 'gone'
  wait: number
}

/** A frame loop that sleeps as soon as `step` returns false. */
function useLoop(step: (dt: number) => boolean) {
  const fn = useRef(step)
  fn.current = step
  const raf = useRef(0)
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      raf.current = 0
    },
    [],
  )
  return useCallback(() => {
    if (raf.current) return
    let last = performance.now()
    const tick = (now: number) => {
      const dt = clamp((now - last) / 1000, 0, 0.033)
      last = now
      raf.current = fn.current(dt) ? requestAnimationFrame(tick) : 0
    }
    raf.current = requestAnimationFrame(tick)
  }, [])
}

/**
 * Toasts with weight. Grab one anywhere and fling it: it spins off the way
 * you threw it and is gone. A half-hearted throw bounces off the edge and
 * slides back. The close button and Escape send one flying too.
 */
export function ToastTossDismiss({
  toasts,
  onDismiss,
  children,
  place = 'bottom-right',
  fixed,
  background = '#ffffff',
  textColor = '#1c2233',
  width = 290,
  escapeSpeed = 600,
  className,
  style,
  ...schedule
}: ToastTossDismissProps) {
  const enabled = useEnabled(schedule)
  const reduced = useReducedMotion()
  const layer = useRef<HTMLDivElement | null>(null)
  const done = useRef(onDismiss)
  done.current = onDismiss
  const s = useRef({ cards: [] as Card[], held: null as Card | null, gx: 0, gy: 0, gt: 0, px: 0, py: 0, vx: 0, vy: 0, at: 0 }).current
  const right = place.endsWith('right')
  const top = place.startsWith('top')

  const step = (dt: number) => {
    const box = layer.current
    if (!box) return false
    const W = box.clientWidth
    const H = box.clientHeight
    let busy = false
    for (const c of [...s.cards]) {
      const { el } = c
      const w = el.offsetWidth
      const h = el.offsetHeight
      const l = el.offsetLeft
      if (c.mode === 'held') {
        const x = s.px - s.gx
        const y = s.py - s.gy
        c.vx = (x - c.x) / Math.max(dt, 0.004)
        c.x = x
        c.y = y
        // it hangs from where it is held, so it tips as it is dragged
        const tip = clamp(s.vx * 0.00022 * (s.gt > 0 ? -1 : 1), -0.4, 0.4)
        c.va += ((tip - c.a) * 160 - c.va * 14) * dt
        c.a += c.va * dt
      } else if (c.mode === 'home') {
        c.vx += (-c.x * 150 - c.vx * 17) * dt
        c.vy += (-c.y * 150 - c.vy * 19) * dt
        c.va += (-c.a * 150 - c.va * 15) * dt
        c.x += c.vx * dt
        c.y += c.vy * dt
        c.a += c.va * dt
        if (Math.abs(c.x) + Math.abs(c.y) < 0.2 && Math.abs(c.vx) + Math.abs(c.vy) < 4 && Math.abs(c.a) < 0.002) {
          c.x = c.y = c.vx = c.vy = c.a = c.va = 0
          el.style.transform = ''
          continue
        }
      } else {
        c.x += c.vx * dt
        c.y += c.vy * dt
        c.a += c.va * dt
        const L = l + c.x
        const T = c.t + c.y
        if (c.mode === 'gone') {
          c.vy += 900 * dt
          const m = Math.max(w, h) * 0.6
          if (L > W + m - w * 0.4 || L < -w - m * 0.4 || T > H + m || T < -h - m * 1.6) {
            s.cards = s.cards.filter((o) => o !== c)
            el.style.visibility = 'hidden'
            done.current(c.id)
            continue
          }
        } else {
          const drag = Math.exp(-dt * 2.4)
          c.vx *= drag
          c.vy *= drag
          c.va *= drag
          if ((L < 0 && c.vx < 0) || (L > W - w && c.vx > 0)) {
            c.x = clamp(L, 0, W - w) - l
            c.va += c.vy * 0.004
            c.vx *= -0.72
          }
          if ((T < 0 && c.vy < 0) || (T > H - h && c.vy > 0)) {
            c.y = clamp(T, 0, H - h) - c.t
            c.va -= c.vx * 0.004
            c.vy *= -0.72
          }
          c.wait -= dt
          if (c.wait < 0) c.mode = 'home'
        }
      }
      busy = true
      const lift = c.mode === 'held' ? 1.03 : 1
      el.style.transform = `translate(${c.x.toFixed(1)}px,${c.y.toFixed(1)}px) rotate(${c.a.toFixed(4)}rad) scale(${lift})`
    }
    // the hand has stopped
    if (performance.now() - s.at > 50) s.vx = s.vy = 0
    return busy
  }
  const wake = useLoop(step)

  const send = (c: Card, vx: number, vy: number) => {
    if (c.mode === 'gone') return
    if (s.held === c) s.held = null
    c.mode = 'gone'
    c.vx = vx
    c.vy = vy
    c.va = clamp((vx - vy) * 0.0045, -9, 9)
    // Move focus before the outgoing toast becomes inert, but leave focus elsewhere alone.
    if (c.el.contains(c.el.ownerDocument.activeElement)) {
      const i = s.cards.indexOf(c)
      const next = s.cards.slice(i + 1).find((o) => o.mode !== 'gone')
        ?? s.cards.slice(0, i).reverse().find((o) => o.mode !== 'gone')
      const target = next?.el.querySelector<HTMLButtonElement>(':scope > button') ?? layer.current
      target?.focus({ preventScroll: true })
    }
    c.el.inert = true
    if (reduced || !enabled) {
      s.cards = s.cards.filter((o) => o !== c)
      done.current(c.id)
    } else wake()
  }
  const close = (id: string | number) => {
    const c = s.cards.find((o) => o.id === id)
    if (c) send(c, right ? 900 : -900, -330)
    else done.current(id)
  }

  // new toasts slide in, and the rest glide when the stack opens or closes up
  useLayoutEffect(() => {
    const els = [...(layer.current?.querySelectorAll<HTMLElement>('[data-toast]') ?? [])]
    s.cards = els.map((el, i) => {
      const id = toasts[i].id
      const old = s.cards.find((o) => o.el === el)
      const t = el.offsetTop
      if (old) {
        if (old.mode !== 'held') old.y += old.t - t
        else s.gy -= old.t - t
        old.t = t
        return old
      }
      const x = reduced ? 0 : (right ? 1 : -1) * (width + 40)
      return { id, el, t, x, y: 0, vx: 0, vy: 0, a: 0, va: 0, mode: 'home', wait: 0 }
    })
    if (reduced) for (const c of s.cards) c.y = 0
    for (const c of s.cards) if (c.mode === 'home') c.el.style.transform = c.x || c.y ? `translate(${c.x}px,${c.y}px)` : ''
    wake()
  }, [toasts, place, width])

  useEffect(() => {
    const el = layer.current
    if (!el || !enabled) return
    /** Speed of the hand over the last 90 ms, so a pause before letting go counts as putting it down. */
    let trail: [number, number, number][] = []
    const track = (e: PointerEvent) => {
      trail.push([e.timeStamp, e.clientX, e.clientY])
      while (trail.length > 2 && e.timeStamp - trail[0][0] > 90) trail.shift()
      const [t, x, y] = trail[0]
      const ms = Math.max(e.timeStamp - t, 12)
      s.vx = ((e.clientX - x) / ms) * 1000
      s.vy = ((e.clientY - y) / ms) * 1000
      s.at = e.timeStamp
      s.px = e.clientX
      s.py = e.clientY
    }
    const down = (e: PointerEvent) => {
      if (e.button || s.held || (e.target as Element).closest('button,a,input')) return
      const c = s.cards.find((o) => o.el.contains(e.target as Node))
      if (!c || c.mode === 'gone') return
      const r = c.el.getBoundingClientRect()
      s.held = c
      c.mode = 'held'
      s.px = e.clientX
      s.py = e.clientY
      s.gx = e.clientX - c.x
      s.gy = e.clientY - c.y
      s.gt = e.clientY - r.top - r.height / 2
      trail = []
      track(e)
      wake()
    }
    const move = (e: PointerEvent) => {
      if (!s.held) return
      track(e)
      wake()
    }
    const up = (e: PointerEvent) => {
      const c = s.held
      if (!c) return
      s.held = null
      track(e)
      const v = e.type === 'pointerup' ? Math.hypot(s.vx, s.vy) : 0
      const r = c.el.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      const mx = r.left + r.width / 2
      const my = r.top + r.height / 2
      const outside = mx < b.left || mx > b.right || my < b.top || my > b.bottom
      const k = v ? Math.max(1, 1100 / v) : 1
      if (v > escapeSpeed) send(c, clamp(s.vx * k, -3200, 3200), clamp(s.vy * k, -3200, 3200))
      else if (outside) send(c, Math.sign(mx - (b.left + b.right) / 2) * 700, s.vy)
      else {
        c.mode = reduced ? 'home' : 'loose'
        c.vx = v ? s.vx : 0
        c.vy = v ? s.vy : 0
        c.va = clamp((c.vx - c.vy) * 0.002, -3, 3)
        c.wait = v > 60 ? 0.5 : 0
        if (reduced) c.x = c.y = c.a = c.vx = c.vy = 0
      }
      wake()
    }
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (s.held) s.held.mode = 'home'
      s.held = null
    }
  }, [enabled, reduced, escapeSpeed])

  // Escape throws out the newest one
  const any = toasts.length > 0
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!any) return
    const key = (e: KeyboardEvent) => {
      const c = s.cards.filter((o) => o.mode !== 'gone').pop()
      if (e.key === 'Escape' && !e.defaultPrevented && c) latest.current(c.id)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [any])

  return (
    <div className={className} data-antic="" style={{ position: 'relative', ...style }}>
      {children}
      <div
        ref={layer}
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        tabIndex={-1}
        style={{
          position: fixed ? 'fixed' : 'absolute',
          inset: 0,
          zIndex: 10,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: top ? 'flex-start' : 'flex-end',
          alignItems: right ? 'flex-end' : 'flex-start',
          gap: 10,
          padding: 16,
          boxSizing: 'border-box',
          pointerEvents: 'none',
          overflow: 'clip',
        }}
      >
        {toasts.map((toast) => {
          const color = toast.color ?? '#4d8dff'
          return (
            <div
              key={toast.id}
              data-toast=""
              style={{
                position: 'relative',
                flex: 'none',
                width,
                maxWidth: '100%',
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '13px 12px 13px 14px',
                borderRadius: 14,
                background,
                color: textColor,
                boxShadow: `inset 0 0 0 1px #0000001a,inset 5px 0 0 ${color},0 14px 30px #0006,0 2px 6px #0004`,
                pointerEvents: 'auto',
                cursor: enabled ? 'grab' : undefined,
                touchAction: enabled ? 'none' : undefined,
                userSelect: 'none',
                WebkitUserSelect: 'none',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  flex: 'none',
                  width: 34,
                  height: 34,
                  marginLeft: 4,
                  borderRadius: 11,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 18,
                  fontWeight: 800,
                  color: '#fff',
                  background: `linear-gradient(160deg,color-mix(in srgb,${color},#fff 28%),${color})`,
                }}
              >
                {toast.icon ?? '✓'}
              </span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, lineHeight: 1.35 }}>
                <span style={{ display: 'block', fontWeight: 700 }}>{toast.title}</span>
                {toast.body && <span style={{ display: 'block', opacity: 0.7, fontSize: 13 }}>{toast.body}</span>}
              </span>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => close(toast.id)}
                style={{ flex: 'none', width: 28, height: 28, padding: 0, border: 0, borderRadius: 8, background: '#8883', color: 'inherit', font: '600 16px/1 system-ui,sans-serif', cursor: 'pointer' }}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
