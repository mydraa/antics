import { Component, Suspense, lazy, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { SHOW_FROM, useLikes } from './likes'
import { PLACES } from './moments'
import { ANTICS, GROUPS, IN_SEASON, NEW, search, type Antic } from './registry'
import { REPO } from './release'
import { TweakContext, type TweakState } from './tweak'

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="antics home">
      <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
        <path d="M5 24c3.5-11 7-16 11-16s7.5 5 11 16" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="16" cy="21" r="2.8" fill="currentColor" />
      </svg>
      antics
    </Link>
  )
}

/** The logo, busy: the arch turns over and the dot winks. */
export function LogoLoader() {
  return (
    <div className="logo-loader" role="status" aria-label="Loading">
      <svg viewBox="0 0 32 32" width="44" height="44" aria-hidden="true">
        <path d="M5 24c3.5-11 7-16 11-16s7.5 5 11 16" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="16" cy="21" r="2.8" fill="currentColor" />
      </svg>
    </div>
  )
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export function TopBar({ search = true }: { search?: boolean }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if ((e.key?.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <header className="topbar">
      <Logo />
      <nav>
        {search && (
          <button type="button" className="search-btn" onClick={() => setOpen(true)}>
            <span>
              Search<span className="wide"> components</span>
            </span>
            <kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>
          </button>
        )}
        <NavLink to="/discover">Discover</NavLink>
        <a href="/#start" className="nav-start">
          Get started
        </a>
        <a href={REPO} className="star" target="_blank" rel="noreferrer" aria-label="Star antics on GitHub">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" fill="currentColor" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          Star
        </a>
      </nav>
      {open && <Palette onClose={() => setOpen(false)} />}
    </header>
  )
}

/* ---------- command palette ---------- */

interface Row {
  key: string
  to: string
  title: string
  sub: string
  tags?: string[]
  badge?: string
}

const row = (a: Antic): Row => ({
  key: a.slug,
  to: `/discover/${a.slug}`,
  title: a.title,
  sub: `in ${a.momentTitle}`,
  tags: a.tags.slice(0, 2),
  badge: a.inSeason ? 'In season' : a.isNew ? 'New' : undefined,
})

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()
  const optionId = (i: number) => `${listId}-option-${i}`

  useLayoutEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    input.current?.focus()
    // Closing before unmount lets the browser restore the previously focused element.
    return () => modal.close()
  }, [])

  const sections = useMemo<{ title: string; rows: Row[] }[]>(() => {
    if (q.trim()) {
      const rows = search(q).slice(0, 12).map(row)
      return rows.length ? [{ title: `${rows.length} result${rows.length > 1 ? 's' : ''}`, rows }] : []
    }
    return [
      { title: 'In season now', rows: IN_SEASON.slice(0, 4).map(row) },
      { title: 'New', rows: NEW.slice(0, 4).map(row) },
      {
        title: 'Moments',
        rows: GROUPS.map((g) => ({
          key: g.id,
          to: `/discover/c/${g.id}`,
          title: g.title,
          sub: `${g.items.length} components`,
        })),
      },
    ].filter((s) => s.rows.length)
  }, [q])
  const rows = sections.flatMap((s) => s.rows)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, q])

  const go = (r?: Row) => {
    if (!r) return
    navigate(r.to)
    onClose()
  }

  // portalled to <body>: the blurred top bar would otherwise trap position:fixed
  return createPortal(
    <dialog
      className="palette-back"
      ref={dialog}
      aria-label="Search components"
      onCancel={(e) => (e.preventDefault(), onClose())}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault()
          onClose()
        }
      }}
      onKeyDown={(e) => {
        // The combobox is the sole tab stop; options are reached with the arrow keys.
        if (e.key === 'Tab') {
          e.preventDefault()
          input.current?.focus()
        }
      }}
    >
      <div className="palette">
        <input
          ref={input}
          value={q}
          placeholder={`Search ${ANTICS.length} components by name, tag or moment…`}
          aria-label="Search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={true}
          aria-controls={listId}
          aria-activedescendant={rows[active] ? optionId(active) : undefined}
          onChange={(e) => (setQ(e.target.value), setActive(0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setActive((i) => Math.max(0, Math.min(rows.length - 1, i + 1))))
            else if (e.key === 'ArrowUp') (e.preventDefault(), setActive((i) => Math.max(0, i - 1)))
            else if (e.key === 'Enter') go(rows[active])
          }}
        />
        <div className="palette-list" ref={list} tabIndex={-1}>
          <div id={listId} role="listbox" aria-label="Search results">
            {sections.map((section) => (
              <div key={section.title} role="group" aria-label={section.title}>
                <div className="palette-title" aria-hidden="true">{section.title}</div>
                {section.rows.map((r) => {
                  const i = rows.indexOf(r)
                  return (
                    <div
                      key={r.key}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === active}
                      className="palette-row"
                      onMouseMove={() => setActive(i)}
                      onClick={() => go(r)}
                    >
                      <span className="palette-name">{r.title}</span>
                      <span className="palette-sub">{r.sub}</span>
                      {r.badge && <span className={`badge${r.badge === 'New' ? '' : ' season'}`}>{r.badge}</span>}
                      <span className="palette-tags">{r.tags?.map((t) => `#${t}`).join(' ')}</span>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          {!rows.length && (
            <div className="palette-empty" role="status">
              Nothing matches “{q}”. Try a moment like <b>loading</b>, <b>404</b> or <b>diwali</b>.
            </div>
          )}
        </div>
        <div className="palette-foot">
          <span>↑↓ move</span>
          <span>↵ open</span>
          <span>esc close</span>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}

/* ---------- code ---------- */

const TOKEN =
  /(\/\/.*$)|("[^"\n]*"|'[^'\n]*'|`[^`]*`)|(<\/?[A-Za-z][\w.]*|\/?>)|\b(import|from|export|const|let|return|function|default|true|false|null)\b|([A-Za-z][\w-]*)(?==)/gm

function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  for (const m of code.matchAll(TOKEN)) {
    const i = m.index
    if (i > last) out.push(code.slice(last, i))
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 't' : m[4] ? 'k' : 'a'
    out.push(
      <span key={i} className={`tok-${cls}`}>
        {m[0]}
      </span>,
    )
    last = i + m[0].length
  }
  out.push(code.slice(last))
  return out
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="copy"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1400)
        })
      }}
    >
      {done ? 'Copied' : label}
    </button>
  )
}

export function Code({ code, plain }: { code: string; plain?: boolean }) {
  const body = useMemo(() => (plain ? code : highlight(code)), [code, plain])
  return (
    <div className="code">
      <CopyButton text={code} />
      <pre>
        <code>{body}</code>
      </pre>
    </div>
  )
}

/* ---------- live preview ---------- */

/** True when the site was updated after this tab was opened: the file names it knows are gone by then. */
async function outdated() {
  const entry = document.querySelector('script[type=module][src]')?.getAttribute('src')
  const page = await fetch('/', { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''), () => '')
  return !!entry && page.includes('id="root"') && !page.includes(entry)
}

class LoadError extends Error {}

/** Fetches a demo. A dropped connection gets two more tries, and a tab from before an update reloads itself. */
async function fetchDemo(load: NonNullable<Antic['loadDemo']>) {
  for (let tries = 0; ; tries++) {
    try {
      return await load()
    } catch {
      if (await outdated()) {
        location.reload()
        return new Promise<never>(() => {})
      }
      if (tries === 2) throw new LoadError()
      await new Promise((done) => setTimeout(done, 700 * (tries + 1)))
    }
  }
}

class Boundary extends Component<{ children: ReactNode; onRetry: () => void }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (error instanceof LoadError) {
      return (
        <div className="preview-msg">
          <p>This preview did not load. Check your connection.</p>
          <button type="button" className="copy" onClick={this.props.onRetry}>
            Try again
          </button>
        </div>
      )
    }
    return (
      <div className="preview-msg">
        This preview crashed: <code>{error.message}</code>
      </div>
    )
  }
}

function LiveDemo({ antic, run = 0 }: { antic: Antic; run?: number }) {
  const [tries, setTries] = useState(0)
  const Demo = useMemo(() => {
    const load = antic.loadDemo
    return load ? lazy(() => fetchDemo(load)) : null
  }, [antic, tries])
  if (!Demo) return <div className="preview-msg">No demo yet.</div>
  return (
    <Boundary key={`${antic.slug}:${run}:${tries}`} onRetry={() => setTries((n) => n + 1)}>
      <Suspense fallback={<LogoLoader />}>
        <Demo />
      </Suspense>
    </Boundary>
  )
}

export function Preview({ antic, tweaks }: { antic: Antic; tweaks: TweakState }) {
  const [run, setRun] = useState(0)
  return (
    <>
      <div className="preview">
        <TweakContext value={tweaks.ctx}>
          <LiveDemo antic={antic} run={run} />
        </TweakContext>
      </div>
      <div className="preview-foot">
        <p className="tryit">
          <b>Try it:</b> {antic.tryIt}
        </p>
        <button type="button" className="copy reset" onClick={() => setRun((n) => n + 1)}>
          Reset
        </button>
      </div>
    </>
  )
}

export function Tags({ tags, link }: { tags: string[]; link?: boolean }) {
  return (
    <span className="tags">
      {tags.map((t) =>
        link ? (
          <Link key={t} className="tag" to={`/discover/tag/${encodeURIComponent(t)}`}>
            {t}
          </Link>
        ) : (
          <span key={t} className="tag">
            {t}
          </span>
        ),
      )}
    </span>
  )
}

export function Badges({ antic }: { antic: Antic }) {
  return (
    <>
      {antic.inSeason && <span className="badge season">In season</span>}
      {antic.isNew && <span className="badge">New</span>}
    </>
  )
}

/**
 * A card whose preview is the real component. It only mounts while the card
 * is on screen, so a long page never runs more than a handful of demos.
 */
export function AnticCard({ antic, note, kept, onKeep }: { antic: Antic; note?: string; kept: boolean; onKeep: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver((entries) => setLive(entries[entries.length - 1].isIntersecting), { rootMargin: '120px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <article className="acard">
      <div className="acard-preview" ref={ref}>
        {live && <LiveDemo antic={antic} />}
      </div>
      <div className="acard-foot">
        <Link to={`/discover/${antic.slug}`}>
          <span className="card-title">{antic.title}</span>
          <span className="acard-note">{note ?? goes(antic)}</span>
        </Link>
        <Heart antic={antic} kept={kept} onKeep={onKeep} />
      </div>
    </article>
  )
}

/** Where a component goes, in words. Loaders stand on their own. */
export const goes = (a: Antic) => (a.moment === 'wait' ? 'Shows while something loads' : PLACES.find((p) => p.id === a.places[0])!.goes)

export function Heart({ antic, kept, onKeep }: { antic: Antic; kept: boolean; onKeep: () => void }) {
  const n = useLikes(antic.slug)
  return (
    <button type="button" className="heart" aria-pressed={kept} aria-label={`Like ${antic.title}`} title={kept ? 'Liked' : 'Like it to see more like this'} onClick={onKeep}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M12 20.5C5 15.5 3 12 3 8.8 3 6 5.2 4 7.7 4c1.8 0 3.4 1 4.3 2.6C12.9 5 14.5 4 16.3 4 18.8 4 21 6 21 8.8c0 3.2-2 6.7-9 11.7z" fill={kept ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      </svg>
      {n >= SHOW_FROM && <span>{n}</span>}
    </button>
  )
}

/** A compact text-only card for shelves and "related" rows. */
export function MiniCard({ antic }: { antic: Antic }) {
  return (
    <Link to={`/discover/${antic.slug}`} className="mini">
      <div className="acard-top">
        <span className="card-title">{antic.title}</span>
        <Badges antic={antic} />
      </div>
      <p>{antic.description}</p>
      <div className="acard-meta">
        <span>{antic.season?.label ?? antic.momentTitle}</span>
      </div>
    </Link>
  )
}
