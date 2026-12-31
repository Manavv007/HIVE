import { bindSessionQuestions } from './sessionQuestions'
import { bindReviewLinks } from './reviewLinks'
import { Contribution, EvidencePath, outcome, reports } from './Contribution'
import { Field } from './field'
import { BudgetReceipt } from './TaskMatch'
import { Landing, BudgetCheck } from './Landing'
import { Decisions, Inbox, Evidence } from './evidence'
import type { Mark } from './session'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  ScanEye,
  Cpu,
  Layers3,
  Check,
  ChevronLeft,
  ChevronRight,
  Menu,
  MessageCircle,
  Download,
  X,
  Activity,
  QrCode,
  Grid2X2,
  MapPin,
  MoveHorizontal,
  Square,
} from 'lucide-react'
import {
  room,
  api,
  Session,
  label,
  post,
  type Mode,
  type Tile,
  type Snapshot,
  type Progress,
} from './session'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'

const params = new URLSearchParams(location.search)
const requestedTime = Number(params.get('seconds'))
const requestedBudget = Number(params.get('mb'))
const reviewOnly = params.has('mb') && requestedBudget !== 50
// Start the module alongside config. Browser load now accounts for the panel
// download while the rest of the app can render independently.
const practice = params.get('practice')
if (!room && !reviewOnly && !practice) {
  const runtime = document.createElement('script')
  runtime.type = 'module'
  runtime.src = '/runtime/index.js'
  document.head.append(runtime)
}
const { role, links, localInference } = await import(/* @vite-ignore */ String('/config.js'))
const mission = role === 'mission'
document.title =
  'HIVE · ' +
  (role === 'host'
    ? 'Volunteer mapping'
    : role === 'field'
      ? 'Pointe-Noire'
      : mission
        ? 'Christchurch'
        : 'Survey evidence')
function Suggestions() {
  const [notice, show] = useState('')
  useEffect(() => {
    const prepare = (e: Event) => draft((e as CustomEvent<string>).detail)
    window.addEventListener('hive-draft', prepare)
    return () => window.removeEventListener('hive-draft', prepare)
  }, [])
  function draft(text: string) {
    const input = document.querySelector<HTMLInputElement>('#ns-input')
    if (!input || input.disabled) return show('Wait for the current request to finish.')
    if (input.value.trim()) show('Your draft is still there. Clear it to use another suggestion.')
    else {
      input.value = text
      input.dispatchEvent(new Event('input', { bubbles: true }))
      show('Draft ready. Edit or send it when you choose.')
    }
    input.focus()
  }
  return (
    <div className="suggestions">
      <small>Try a question</small>
      {[
        ['My data budget', 'I have 5 MB and one minute. Which tasks are available?'],
        ['Device requirements', 'Can I contribute without a GPU?'],
        ['Privacy', 'What information goes to another publisher when I request availability?'],
      ].map(([label, text]) => (
        <button
          id={label === 'My data budget' ? 'budget-draft' : undefined}
          key={label}
          type="button"
          onClick={() => draft(text)}
        >
          {label}
        </button>
      ))}
      <small role="status">{notice}</small>
    </div>
  )
}
function Assistant({ onReady }: { onReady: (ready: boolean) => void }) {
  const [status, set] = useState('Loading browser agents…')
  useEffect(() => {
    let mounted = true
    let disconnect: (() => void) | undefined
    import(/* @vite-ignore */ String('/runtime/index.js'))
      .then(async ({ boot }) => {
        if (!mounted) return
        await boot('#agent-app', {
          originUrl: location.origin,
          sandboxWorkerUrl: location.origin + '/runtime/sandbox-worker.js',
        })
        if (!mounted) return
        // The reference runtime owns provider selection and key saving.
        for (const id of ['key', 'apply', 'input', 'send']) {
          if (!document.querySelector('#agent-app #ns-' + id)) throw Error('Missing agent control')
        }
        onReady(true)
        const log = document.getElementById('ns-msgs')
        if (log) {
          const unbindLinks = role === 'host' ? bindReviewLinks(log, links.reviewUrl) : undefined
          const unbindQuestions =
            role === 'evidence'
              ? undefined
              : bindSessionQuestions(
                  log,
                  role === 'field' || (role === 'host' && links.selected === 'field'),
                )
          disconnect = () => {
            unbindLinks?.()
            unbindQuestions?.()
          }
          log.tabIndex = 0
          log.setAttribute('aria-label', 'Conversation')
          log.setAttribute('role', 'log')
        }
        set('Browser agents ready')
      })
      .catch(() => set('Agent runtime unavailable. Direct participation still works.'))
    return () => {
      mounted = false
      disconnect?.()
    }
  }, [])
  return (
    <section id="assistant" className="box">
      <div className="row">
        <h2>Ask HIVE</h2>
        <small>{status}</small>
      </div>
      <p>
        {localInference
          ? 'This build defaults to a local model. No API key is required. A saved or manually selected provider may send your messages and tool results off this device.'
          : 'Choose your inference provider in settings. It receives your messages and tool results and may charge for usage.'}{' '}
        Chat is optional. Check live counts against the board. Only you can start a contribution.
        {role === 'host' &&
          ' The guide uses the default publisher. Changing the preview only changes the task finder.'}
      </p>
      {role === 'host' && <BudgetCheck selected={links.selected} />}
      {role === 'host' && status === 'Browser agents ready' && <Suggestions />}
      {role === 'host' && <BudgetReceipt />}
      <div id="agent-app">
        <div data-ns-slot="header" />
        <div className="assistant-panels">
          <div data-ns-slot="chat" />
          <div data-ns-slot="agents" />
        </div>
        <div data-ns-slot="settings" />
      </div>
    </section>
  )
}
function Modal({
  close,
  title,
  children,
}: {
  close: () => void
  title: string
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const opener = document.activeElement
    ref.current?.showModal()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Close" className="icon" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
function Share({ close }: { close: () => void }) {
  const [qr, set] = useState('')
  const url = location.origin + (room ? '/?room=' + room : '/')
  useEffect(() => {
    import('qrcode').then((q) => q.toDataURL(url, { width: 220 })).then(set)
  }, [])
  return (
    <Modal title="Invite a reviewer" close={close}>
      <p>
        Opening this link lets another person review a different tile. Each device chooses when to start.
      </p>
      {['localhost', '127.0.0.1'].includes(location.hostname) ? (
        <p className="note">
          This preview is local. Open another browser window on this computer. A phone needs a reachable
          mission URL.
        </p>
      ) : (
        qr && <img className="qr" src={qr} alt="QR code for this survey" />
      )}
      <a className="button" href={url} target="_blank" rel="noopener">
        Open mission <ArrowUpRight size={18} />
      </a>
    </Modal>
  )
}
function Credits() {
  return (
    <p className="credits">
      Imagery via <a href="https://registry.opendata.aws/nz-imagery/">LINZ</a> · Christchurch City
      Council / AAM NZ (2015–16) · Environment Canterbury / Aerial Surveys (2025) · Cropped, resampled
      and combined. Model training used Environment Canterbury / Landpro (2020–21) and Crown copyright
      LINZ NZ Building Outlines under{' '}
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
    </p>
  )
}
type Outlines = Record<'before' | 'after' | 'unmatched', string[]>
function Outline({
  lines,
  tile,
  clip,
  accent = false,
}: {
  lines: string[]
  tile?: number
  clip?: string
  accent?: boolean
}) {
  const box =
    tile === undefined
      ? '0 0 1024 768'
      : (tile % 8) * 128 + ' ' + Math.floor(tile / 8) * 128 + ' 128 128'
  return (
    <svg
      className={accent ? 'outlines added' : 'outlines'}
      viewBox={box}
      style={{ clipPath: clip }}
      aria-hidden="true"
    >
      <path fillRule="evenodd" d={lines.join('')} />
    </svg>
  )
}
type PhotoProps = { tile: number; outlines?: Outlines; mark?: Mark; onMark?: (m: Mark) => void }
function Crop({ tile, year, outlines, mark, onMark }: PhotoProps & { year: 'before' | 'after' }) {
  const marked = mark?.year === year
  const date = year === 'before' ? '2015–16' : '2025'
  return (
    <figure>
      <div
        className="crop"
        style={{
          backgroundImage: 'url(/data/' + year + '.webp)',
          backgroundPosition: ((tile % 8) / 7) * 100 + '% ' + (Math.floor(tile / 8) / 5) * 100 + '%',
        }}
      >
        {outlines && <Outline tile={tile} lines={outlines[year]} />}
        {outlines && year === 'after' && <Outline tile={tile} lines={outlines.unmatched} accent />}
        {onMark && (
          <button
            className="pinTarget"
            aria-label={'Mark ' + date + ' photo'}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const pixel = (r: number) => Math.min(127, Math.max(0, Math.floor(r * 128)))
              onMark({
                year,
                x: e.detail ? pixel((e.clientX - rect.left) / rect.width) : 64,
                y: e.detail ? pixel((e.clientY - rect.top) / rect.height) : 64,
              })
            }}
            onKeyDown={(e) => {
              if (!e.key.startsWith('Arrow')) return
              e.preventDefault()
              const { x, y } = marked ? mark : { x: 64, y: 64 }
              const step = e.shiftKey ? 8 : 1
              const move = (v: number) => Math.max(0, Math.min(127, v))
              onMark({
                year,
                x: move(x + step * (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'))),
                y: move(y + step * (Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'))),
              })
            }}
          />
        )}
        {marked && (
          <span
            className="pin"
            style={{ left: ((mark.x + 0.5) / 128) * 100 + '%', top: ((mark.y + 0.5) / 128) * 100 + '%' }}
          />
        )}
      </div>
      <figcaption>{date}</figcaption>
    </figure>
  )
}
function Pair(props: PhotoProps) {
  return (
    <div className="pair">
      <Crop year="before" {...props} />
      <Crop year="after" {...props} />
    </div>
  )
}
function SurveyResults({
  tiles,
  inspect,
  online,
}: {
  tiles: Tile[]
  inspect: (id: number) => void
  online: boolean
}) {
  const reviewed = tiles.filter((t) => t.reviewId)
  const groups = [
    ['Confirmed change', reviewed.filter((t) => t.verdict === 'confirmed' && t.finding === 'change')],
    ['Awaiting review', reviewed.filter((t) => t.verdict === 'pending')],
    ['Unchanged', reviewed.filter((t) => t.verdict === 'confirmed' && t.finding === 'same')],
    ['Rejected', reviewed.filter((t) => t.verdict === 'rejected')],
  ] as const
  const [selection, pick] = useState<{ group: number; tile: number }>()
  const index =
    selection && groups[selection.group][1].length
      ? selection.group
      : groups.findIndex(([, items]) => items.length)
  const rows = groups[index]?.[1] ?? []
  const current = rows.find((t) => t.tile === selection?.tile) ?? rows[0]
  const changed = groups[0][1].length
  const position = rows.indexOf(current)
  const combined = reviewed.filter((t) => t.computeId).length
  return (
    <section className="surveyResults" aria-label="Mapping outcomes">
      <small className="eyebrow">
        {online ? 'CHRISTCHURCH · PUBLIC SURVEY' : 'OFFLINE · LAST KNOWN SURVEY'}
      </small>
      <h3>What did volunteers find?</h3>
      <p>
        {reviewed.length} of {tiles.length} areas reviewed by people · {combined} also checked by a
        browser model.
      </p>
      <p>
        {changed ? (
          <>
            <strong>
              {changed} {changed === 1 ? 'area qualifies' : 'areas qualify'} for the change map
            </strong>{' '}
            · {(changed * 0.36).toFixed(2)} ha of survey coverage. Each square covers 60 × 60 m. The area
            of changed roofs is unknown.
          </>
        ) : (
          'No changes confirmed yet. A curator checks each report before it can appear on the change map.'
        )}
      </p>
      {current ? (
        <>
          <div className="outcomeFilters">
            {groups.map(([name, items], i) => (
              <button
                key={name}
                disabled={!items.length}
                aria-pressed={index === i}
                onClick={() => pick({ group: i, tile: items[0].tile })}
              >
                {name} · {items.length}
              </button>
            ))}
          </div>
          <div className="resultDetail">
            <Pair tile={current.tile} mark={current.mark} />
            <div>
              <div aria-live="polite" aria-atomic="true">
                <strong>
                  {label(current.tile)} · {outcome(current)}
                </strong>
                <p>
                  Volunteer response · {current.vote && reports[current.vote]}
                  {current.mark ? ' · Pin shown' : ''}
                </p>
                <p>
                  {
                    [
                      'The confirmed export includes this square.',
                      'A mapper can check the two photos and decide whether this area changed.',
                      'A curator checked this square and found no change. It stays out of the change map.',
                      'This report was rejected. That leaves the question of change unresolved.',
                    ][index]
                  }
                </p>
              </div>
              <button className="text" onClick={() => inspect(current.tile)}>
                Open evidence for {label(current.tile)} <ArrowRight size={16} />
              </button>
              {rows.length > 1 && (
                <div className="resultPaging">
                  {[-1, 1].map((d) => (
                    <button
                      key={d}
                      onClick={() =>
                        pick({
                          group: index,
                          tile: rows[(position + d + rows.length) % rows.length].tile,
                        })
                      }
                    >
                      {d < 0 ? 'Previous area' : 'Next area'}
                    </button>
                  ))}
                  <small>
                    {position + 1} / {rows.length}
                  </small>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="resultDetail">
          <Pair tile={43} />
          <div>
            <strong>Photo example · F4</strong>
            <p>
              Look at the dark roofs near the centre of the earlier photo. A pale surface is visible
              there in 2025. The images alone cannot tell us why.
            </p>
            <small>This example contributes nothing to the public totals.</small>
          </div>
        </div>
      )}
    </section>
  )
}

function ReviewTask({
  tile,
  busy,
  submit,
  rehearsal = false,
}: {
  rehearsal?: boolean
  tile: number
  busy?: boolean
  submit: Session['submit']
}) {
  const [mark, pin] = useState<Mark>()
  const [overlay, compare] = useState(false)
  const [position, move] = useState(50)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [])
  return (
    <>
      <h3 className="sr" tabIndex={-1} ref={heading}>
        Review cell {label(tile)}. Compare both years.
      </h3>
      {overlay ? (
        <div className="scene tileLens">
          <Crop year="after" tile={tile} mark={mark} />
          <div className="lensCover" style={{ clipPath: 'inset(0 ' + (100 - position) + '% 0 0)' }}>
            <Crop year="before" tile={tile} mark={mark} />
          </div>
          <div className="divider" style={{ left: position + '%' }}>
            <span>
              <ChevronLeft size={17} />
              <ChevronRight size={17} />
            </span>
          </div>
          <input
            type="range"
            aria-label="Compare this cell"
            aria-valuetext={position + '% earlier imagery, ' + (100 - position) + '% newer imagery'}
            value={position}
            onChange={(e) => move(+e.target.value)}
          />
        </div>
      ) : (
        <Pair tile={tile} mark={mark} onMark={pin} />
      )}
      <button className="lensToggle text" onClick={() => compare(!overlay)}>
        <MoveHorizontal size={16} />
        {overlay ? 'Side by side' : 'Slide to compare'}
      </button>
      <details className="reviewHelp">
        <summary>How to judge a change</summary>
        <p>
          Compare corners and edges against nearby streets. A colour difference alone does not show a
          shape change. If trees, blur or shadows hide the roof, choose Unsure.
        </p>
      </details>
      <p>Has a roof appeared, disappeared or changed shape? Ignore trees and shadows.</p>
      {mark ? (
        <div className="row">
          <small role="status">
            Pin on {mark.year === 'after' ? '2025' : '2015–16'} · {mark.x}, {mark.y}
          </small>
          <button className="clearPin" onClick={() => pin(undefined)}>
            Clear pin
          </button>
        </div>
      ) : (
        <small>
          {overlay
            ? 'Switch to side by side to add a pin.'
            : rehearsal
              ? 'Optional · Tap a roof to practice placing a pin. It stays on this page.'
              : 'Optional · Tap a roof to mark the change. Use arrow keys for fine adjustments. Only Changed sends a pin.'}
        </small>
      )}
      <div className="votes">
        {(['change', 'same', 'unsure', 'skip'] as const)
          .filter((v) => !rehearsal || v !== 'skip')
          .map((v) => (
            <button
              key={v}
              disabled={busy}
              onClick={() => submit(v === 'change' && mark ? { vote: 'change', mark } : v)}
            >
              {{ change: 'Changed', same: 'Same', unsure: 'Unsure', skip: 'Skip & end' }[v]}
            </button>
          ))}
      </div>
    </>
  )
}
function MapView({
  s,
  inspect,
  focus,
  outlines,
  toggleOutlines,
  waiting,
  blinded,
}: {
  s?: Snapshot
  inspect: (t: number) => void
  focus?: number
  outlines?: Outlines
  toggleOutlines: () => void
  waiting: string
  blinded: boolean
}) {
  const [split, setSplit] = useState(43)
  const [grid, toggle] = useState(false)
  return (
    <section className="mapbox">
      <div className="scene">
        <img src="/data/after.webp" width="1024" height="768" alt="2025 aerial survey of Christchurch" />
        {(!grid || blinded) && (
          <>
            <img
              src="/data/before.webp"
              width="1024"
              height="768"
              alt="Earlier survey, 2015–16"
              style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
            />
            {outlines && (
              <>
                <Outline lines={outlines.before} clip={'inset(0 ' + (100 - split) + '% 0 0)'} />
                <Outline lines={outlines.after} clip={'inset(0 0 0 ' + split + '%)'} />
                <Outline lines={outlines.unmatched} clip={'inset(0 0 0 ' + split + '%)'} accent />
              </>
            )}
            <span className="year left">2015–16</span>
            <span className="year right">2025</span>
            <div className="divider" style={{ left: split + '%' }}>
              <span>
                <ChevronLeft size={17} />
                <ChevronRight size={17} />
              </span>
            </div>
            <input
              aria-label="Compare survey years"
              type="range"
              min={0}
              max={100}
              value={split}
              onChange={(e) => setSplit(+e.target.value)}
            />
          </>
        )}
        {grid && !blinded && (
          <div className="grid">
            {s?.tiles.map((t) => (
              <button
                key={t.tile}
                aria-label={'Inspect ' + label(t.tile)}
                onClick={() => inspect(t.tile)}
                className={
                  focus === t.tile || s.active.some((a) => a.tile === t.tile)
                    ? 'working'
                    : t.verdict === 'confirmed'
                      ? 'confirmed'
                      : t.vote
                        ? 'reviewed'
                        : t.score !== undefined
                          ? 'computed'
                          : ''
                }
              >
                {label(t.tile)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="bar row">
        <span>
          {grid && !blinded ? (
            <>
              <Layers3 size={16} /> Select a cell for evidence
            </>
          ) : (
            <>
              <MoveHorizontal size={17} /> Drag to compare
            </>
          )}
        </span>
        <button className="text" disabled={blinded} onClick={() => toggle(!grid)}>
          <Grid2X2 size={16} />
          {grid && !blinded ? 'Compare years' : 'Inspect grid'}
        </button>
      </div>
      {!blinded && s?.tiles.every((t) => t.score !== undefined) && !grid && (
        <div className="layerbar">
          <button
            className="text"
            aria-pressed={!!outlines}
            onClick={toggleOutlines}
            disabled={waiting === 'Loading…'}
          >
            <Layers3 size={16} />
            {outlines ? 'Hide roof outlines' : 'Show roof outlines'}
          </button>
          {outlines ? (
            <span>
              <i />
              Predicted roof <i />
              {outlines.unmatched.length} unmatched regions
            </span>
          ) : (
            <span role="status">{waiting || 'Unverified model predictions'}</span>
          )}
        </div>
      )}
    </section>
  )
}
function Detail({
  t,
  close,
  outlines,
  online,
}: {
  online: boolean
  t: Tile
  close: () => void
  outlines?: Outlines
}) {
  return (
    <Modal close={close} title={'Cell ' + label(t.tile)}>
      <Pair tile={t.tile} outlines={outlines} mark={t.mark} />
      {t.mark && (
        <p>
          Reviewer pin · {t.mark.year === 'after' ? '2025' : '2015–16'} · pixel {t.mark.x}, {t.mark.y}
        </p>
      )}
      <EvidencePath tile={t} online={online} />
      {t.roofArea && (
        <div className="arearead">
          <strong>Predicted roof cover</strong>
          <span>
            {t.roofArea[0].toLocaleString()} → {t.roofArea[1].toLocaleString()} m²
          </span>
          <strong>2025 uncertainty</strong>
          <span>{t.uncertainty} / 100</span>
        </div>
      )}
      {outlines && (
        <p>
          Green outlines show predicted roofs. Amber marks parts without a nearby match in the older
          survey. Alignment errors can cause false changes.
        </p>
      )}
      <p>60 × 60 m · Change score {t.score ?? 'unavailable'}</p>
      <p>
        Uncertainty measures ambiguous roof pixels. Change scores also respond to trees, shadows and road
        works. Model checks verify numerical consistency only.
      </p>
      {t.computeId && <small>Compute receipt {t.computeId}</small>}
      {!room && <Decisions t={t} />}
    </Modal>
  )
}
function Contributions({ s, inspect }: { s: Snapshot; inspect: (tile: number) => void }) {
  const { workers, transfers, recovered } = s.contributions
  if (!workers.length && !transfers.length) return null
  const running = workers.filter((w) => w.tile !== undefined).length
  return (
    <section className="contributions" aria-label="Compute contributions">
      <div className="contribTitle">
        <strong>
          <Cpu size={18} /> Compute contributions
        </strong>
        <span>
          {running} working · {recovered} recovered
        </span>
      </div>
      <div className="workerRows">
        {workers.map((w) => (
          <div key={w.number} className="workerRow">
            <span>Session {w.number}</span>
            <div className="workerTrack" aria-hidden="true">
              <div style={{ width: (w.completed / 48) * 100 + '%' }} />
            </div>
            <span>{w.completed} / 48</span>
            {w.tile === undefined ? (
              <span>Idle</span>
            ) : (
              <button onClick={() => inspect(w.tile!)}>Checking {label(w.tile)}</button>
            )}
          </div>
        ))}
      </div>
      {transfers.length > 0 && (
        <div className="transfers">
          {transfers.map((t) => (
            <button key={t.tile} onClick={() => inspect(t.tile)}>
              <b>{label(t.tile)}</b> Session {t.from} → {t.to} ·{' '}
              {t.recovered
                ? 'Recovered'
                : s.active.some((a) => a.mode === 'compute' && a.tile === t.tile)
                  ? 'Reassigned'
                  : 'Released'}
            </button>
          ))}
        </div>
      )}
      <p>
        Bars show each session’s share of the 48 cells. Recovered cells count once, under the session
        that finished the check.
      </p>
    </section>
  )
}
function RoomButton({ mode }: { mode: Mode }) {
  const [busy, lock] = useState(false)
  const [error, report] = useState('')
  async function create() {
    lock(true)
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      })
      const data = await res.json()
      if (!res.ok || !data.id) throw Error()
      const destination = new URL('/', location.origin)
      destination.searchParams.set('room', data.id)
      if (mode === 'compute') {
        destination.searchParams.set('mode', 'compute')
        destination.searchParams.set('mb', '50')
      }
      location.assign(destination.href)
    } catch {
      lock(false)
      report('Could not create a room. Try again later.')
    }
  }
  return (
    <>
      <button className="button" disabled={busy} onClick={create}>
        {busy ? 'Creating…' : room ? 'Start fresh room' : 'Create rehearsal room'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
function Mission({ working }: { working: (value: boolean) => void }) {
  const [expired, expire] = useState(false)
  const [expires, until] = useState(0)
  const [s, set] = useState<Snapshot>()
  const [online, connect] = useState(false)
  const [mode, select] = useState<Mode>(
    requestedBudget === 50 && params.get('mode') === 'compute' ? 'compute' : 'review',
  )
  const [seconds, time] = useState([30, 60, 180].includes(requestedTime) ? requestedTime : 60)
  const [p, progress] = useState<Progress>()
  const [now, tick] = useState(Date.now)
  const [outlineData, saveOutlines] = useState<Outlines>()
  const [show, visible] = useState(false)
  const [waiting, wait] = useState('')
  async function toggleOutlines() {
    if (outlineData) return visible(!show)
    wait('Loading…')
    try {
      const r = await fetch(api('outlines'))
      if (!r.ok) throw Error()
      saveOutlines(await r.json())
      visible(true)
      wait('')
    } catch {
      wait('Outlines unavailable. Try again.')
    }
  }
  const [inspect, view] = useState<number>()
  const active = p && !p.finished
  useEffect(() => working(Boolean(active)), [active, working])
  const run = useRef<Session | null>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (active !== undefined && innerWidth < 881) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  useEffect(() => {
    const receive = (data: string) => {
      let snapshot: Snapshot
      try {
        snapshot = JSON.parse(data)
        if (snapshot.tiles.length !== 48 || !snapshot.open || !Array.isArray(snapshot.active))
          throw Error()
      } catch {
        connect(false)
        return
      }
      set(snapshot)
      run.current?.wake(snapshot)
      connect(true)
    }
    const polling =
      !!room ||
      location.hostname.endsWith('.trycloudflare.com') ||
      import.meta.env.VITE_HIVE_POLL === '1'
    const events = polling ? null : new EventSource('/api/events')
    let closed = false,
      timer: number
    async function poll() {
      if (document.hidden) {
        timer = window.setTimeout(poll, 2000)
        return
      }
      try {
        const r = await fetch(api('state'), { cache: 'no-store', signal: AbortSignal.timeout(8000) })
        if (room && r.status === 410) {
          if (!closed) {
            connect(false)
            expire(true)
            run.current?.stop('Room expired')
          }
          return
        }
        if (!r.ok) throw Error()
        const data = await r.text()
        if (room) {
          const state = JSON.parse(data)
          if (!state.rehearsal) throw Error()
          until(state.expires)
        }
        if (!closed) receive(data)
      } catch {
        if (!closed) connect(false)
      }
      if (!closed) timer = window.setTimeout(poll, 2000)
    }
    if (events) {
      events.onmessage = (e) => receive(e.data)
      events.onerror = () => connect(false)
    } else void poll()
    const stop = () => run.current?.stop('Stopped when the page was hidden or disconnected')
    const visibility = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('offline', stop)
    window.addEventListener('pagehide', stop)
    return () => {
      closed = true
      clearTimeout(timer)
      events?.close()
      stop()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('offline', stop)
      window.removeEventListener('pagehide', stop)
    }
  }, [])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => tick(Date.now()), 250)
    return () => clearInterval(timer)
  }, [active])
  const tiles = s?.tiles || []
  const reviews = tiles.filter((t) => t.vote).length
  const models = tiles.filter((t) => t.score !== undefined).length
  const seeds = s?.seeds ?? []
  const blinded = Boolean(active && p.mode === 'review')
  const outlines = show && !blinded ? outlineData : undefined
  const start = () => {
    if (active || document.hidden || (reviewOnly && mode === 'compute')) return
    tick(Date.now())
    run.current = new Session(mode, seconds, progress)
  }
  return (
    <>
      {room && (
        <section className="roomBanner">
          <strong>Rehearsal · {room.slice(0, 8)}</strong>
          <p>
            {expired
              ? 'Room expired or unavailable.'
              : 'Only people with the link can join. Reviews and CPU results stay separate from public work. Use Invite to pair devices.'}
          </p>
          {!!expires && !expired && (
            <small>
              Expires at {new Date(expires).toLocaleTimeString()} · A fresh room needs a new invite.
            </small>
          )}
          {(!p || p.finished) && <RoomButton mode={mode} />}
        </section>
      )}
      <div className="title row">
        <div>
          <small className="eyebrow">
            <MapPin size={14} /> FIELD STUDY 01 <b>/</b> NEW ZEALAND
          </small>
          <h1>Christchurch</h1>
        </div>
        <span className="live">
          <i className={online ? 'on' : ''} />
          {expired ? 'Expired' : online ? (room ? 'Room connected' : 'Live queue') : 'Reconnecting'}
        </span>
      </div>
      <div className={blinded ? 'layout reviewing' : 'layout'}>
        <MapView
          s={s}
          inspect={view}
          focus={p?.task?.tile}
          outlines={outlines}
          toggleOutlines={toggleOutlines}
          waiting={waiting}
          blinded={blinded}
        />
        <section className="panel" ref={panel}>
          {!p ? (
            <>
              <small className="eyebrow">
                <Activity size={15} /> VOLUNTEER SESSION
              </small>
              <h2>
                Give {seconds === 60 ? 'a minute' : seconds === 180 ? 'three minutes' : '30 seconds'}.
              </h2>
              <p>Help mappers find roof changes between two aerial surveys. Choose how to contribute.</p>
              <div className="options">
                {(['review', 'compute'] as const).map((m) => (
                  <button
                    key={m}
                    disabled={reviewOnly && m === 'compute'}
                    aria-pressed={mode === m}
                    onClick={() => select(m)}
                  >
                    {m === 'review' ? <ScanEye /> : <Cpu />}
                    <span>
                      {m === 'review' ? 'Review images' : 'Share compute'}
                      <small>
                        {m === 'review'
                          ? 'Compare by eye · 5 MB budget'
                          : reviewOnly
                            ? 'Outside your 5 MB limit'
                            : 'Local CPU · 50 MB budget'}
                      </small>
                    </span>
                    <i>{mode === m && <Check size={14} />}</i>
                  </button>
                ))}
              </div>
              <div className="duration">
                {[30, 60, 180].map((d) => (
                  <button key={d} aria-pressed={d === seconds} onClick={() => time(d)}>
                    {d === 30 ? '30 sec' : d === 60 ? '1 min' : '3 min'}
                  </button>
                ))}
              </div>
              <div className="consent">
                {mode === 'compute'
                  ? 'Tests your processor and compares photos on this device. Downloads about 16 MB and may store 15 MB for reuse. Sends roof shapes, measurements and scores to this mission. May use extra battery.'
                  : 'Sends your choices and optional roof pin to this mission for curator review.'}{' '}
                Stops if hidden. Budget covers session assets, excluding network overhead.
                {mode === 'compute' && ' Your browser may wait for more areas until time runs out.'}
              </div>
              <button className="primary" disabled={!online || !s?.open[mode]} onClick={start}>
                {online && !s?.open[mode]
                  ? 'No open tasks'
                  : mode === 'review'
                    ? 'Start reviewing'
                    : 'Start computing'}
                <ArrowRight size={20} />
              </button>
              {!room && (
                <>
                  {online && !s?.open[mode] && (
                    <p role="status">
                      {mode === 'compute'
                        ? 'No public CPU checks are available. Run the same model in a rehearsal room.'
                        : 'No public photos are available. Try a rehearsal room or practice below.'}
                    </p>
                  )}
                  <RoomButton mode={mode} />
                  <small>
                    Try real compute or pair devices for one hour without using public tasks.
                  </small>
                </>
              )}
              {online && s?.open[mode] === 0 && (
                <>
                  {room && (
                    <p>
                      No tasks left in this room for this activity. Create a new room above or switch
                      projects.
                    </p>
                  )}
                  <Finder />
                </>
              )}
              <a className="practiceLink" href="/?practice=mission">
                Practice without submitting
              </a>
            </>
          ) : p.finished ? (
            <>
              <Contribution progress={p} tiles={tiles} inspect={view} online={online} />
              <Finder />
              {p.stats && (
                <details className="runtimeStats">
                  <summary>Time and data used</summary>
                  <small
                    data-testid="worker-stats"
                    data-transfer={p.stats.bytes}
                    data-setup={p.stats.setupMs}
                    data-reused={String(p.stats.reused)}
                  >
                    {p.stats.reused ? 'Reused verified runtime · ' : ''}Setup {p.stats.setupMs} ms · CPU
                    check {p.stats.probeMs} ms
                    {p.stats.bytes !== null && (
                      <>
                        {' '}
                        · {(p.stats.bytes / 1e6).toFixed(2)} MB transferred for runtime, models and
                        imagery
                      </>
                    )}
                  </small>
                </details>
              )}
              {p.offerReview && !!s?.open.review && (
                <button
                  className="primary"
                  onClick={() => {
                    select('review')
                    progress(undefined)
                  }}
                >
                  Choose image review
                </button>
              )}
              <button className="primary" onClick={() => progress(undefined)}>
                Back to mission <ArrowRight size={18} />
              </button>
            </>
          ) : (
            <>
              <progress
                max={seconds}
                value={Math.max(0, (p.ends - now) / 1000)}
                aria-label="Time remaining"
              />
              <div className="row">
                <small className="eyebrow">
                  {mode.toUpperCase()} / {p.accepted.length} RECORDED
                </small>
                <strong>{Math.max(0, Math.ceil((p.ends - now) / 1000))}s</strong>
              </div>
              <h2>{p.task ? 'Cell ' + label(p.task.tile) : 'Working…'}</h2>
              {p.task && mode === 'compute' && <Pair tile={p.task.tile} />}
              {mode === 'review' && p.task ? (
                <>
                  {p.taskEnds && p.taskEnds < p.ends - 1000 && (
                    <small>Cell expires in {Math.max(0, Math.ceil((p.taskEnds - now) / 1000))}s</small>
                  )}
                  <ReviewTask
                    key={p.task.id}
                    tile={p.task.tile}
                    busy={p.busy}
                    submit={async (value) => {
                      await run.current?.submit(value)
                    }}
                  />
                </>
              ) : (
                <p role="status">{p.message}</p>
              )}
              <button className="stop" onClick={() => run.current?.stop()}>
                <Square size={13} fill="currentColor" /> Stop session
              </button>
            </>
          )}
        </section>
      </div>
      <section className="board box">
        <div className="row">
          <h2>Mission progress</h2>
          {!room && (
            <a className="text" download="hive-review-areas.geojson" href="/api/export">
              <Download size={16} />
              Confirmed areas
            </a>
          )}
        </div>
        <div className="stats">
          {[
            ['Model checks', models],
            ['Human reviews', reviews],
            ['Confirmed changes', seeds.length],
            ['Active tasks', s?.active.length ?? 0],
          ].map(([k, v], i) => (
            <div key={k}>
              <small>{k}</small>
              <strong>
                {v}
                {i < 2 && <em> / 48</em>}
              </strong>
            </div>
          ))}
        </div>
        {!room && s && !blinded && <SurveyResults tiles={s.tiles} inspect={view} online={online} />}
        <div className="strip">
          {tiles.map((t) => (
            <button
              key={t.tile}
              disabled={blinded}
              onClick={() => view(t.tile)}
              title={label(t.tile)}
              aria-description={
                s?.active.some((a) => a.tile === t.tile)
                  ? 'Active'
                  : t.verdict === 'confirmed'
                    ? 'Confirmed'
                    : t.vote
                      ? 'Reviewed'
                      : t.score !== undefined
                        ? 'Computed'
                        : 'Open'
              }
              aria-label={'View ' + label(t.tile)}
              className={
                s?.active.some((a) => a.tile === t.tile)
                  ? 'working'
                  : t.verdict === 'confirmed'
                    ? 'confirmed'
                    : t.vote
                      ? 'reviewed'
                      : t.score !== undefined
                        ? 'computed'
                        : ''
              }
            >
              {label(t.tile)}
            </button>
          ))}
        </div>
        <div className="legend">
          <span>Open</span>
          <span>Active</span>
          <span>Computed</span>
          <span>Reviewed</span>
          <span>Confirmed</span>
        </div>
        {!room && s && !blinded && <Inbox s={s} inspect={view} />}
        {s && !blinded && <Contributions s={s} inspect={view} />}
        {!!s?.quarantined && <p>{s.quarantined} mismatched result(s) quarantined.</p>}
        {!room && models === 48 && !blinded && (
          <div className="proposals">
            <div>
              <strong>Roof candidates</strong>
              <p>
                Both surveys and unmatched 2025 regions. Shadows, missing detections and image shifts can
                all look like change. These outlines have no curator approval.
              </p>
            </div>
            <a className="text" download="hive-unverified-roofs.geojson" href="/api/candidates">
              <Download size={16} />
              Unverified GeoJSON
            </a>
          </div>
        )}
        {models > 0 && !!s?.reviewOrder.length && !blinded && (
          <section className="priorities" aria-label="Review priorities">
            <strong>{s.ranking.policy === 'assisted' ? 'Correction follow-up' : 'Roof density'}</strong>
            <p aria-live="polite">
              {s.ranking.sources.length
                ? 'Guided by ' +
                  s.ranking.sources.map(label).join(', ') +
                  '. Compare each rank with density alone.'
                : 'Cells with more predicted roof cover come first.'}{' '}
              {s.ranking.auditNext
                ? 'Next assignment is a random audit.'
                : 'Every fifth assignment is a random audit.'}
            </p>
            <div className="picks">
              {s.reviewOrder.slice(0, 3).map((i, index) => {
                const p = tiles[i].priority
                return (
                  <button key={i} onClick={() => view(i)}>
                    <strong>
                      {index + 1} · {label(i)}
                    </strong>
                    {!p ? (
                      'Awaiting compute'
                    ) : p.source === undefined ? (
                      <span>{p.density}% roof cover</span>
                    ) : (
                      <>
                        <b>
                          #{p.baseRank} → #{p.rank} · {p.score}/100
                        </b>
                        <span>
                          {p.similarity}% similar to {label(p.source)} · {tiles[i].uncertainty}%
                          uncertainty · {p.gap}% gaps
                        </span>
                      </>
                    )}
                  </button>
                )
              })}
            </div>
            {s.ranking.sources.length === 0 && s.related.length > 0 && (
              <details>
                <summary>Similar cells for inspection</summary>
                <p>
                  These 2025 images resemble confirmed changes. They do not affect assignments unless a
                  curator enables follow-up.
                </p>
                {s.related.slice(0, 3).map((i) => (
                  <button className="text" key={i} onClick={() => view(i)}>
                    {label(i)} · {tiles[i].similarity}% similar
                  </button>
                ))}
              </details>
            )}
            {s.ranking.sources.length > 0 && (
              <small>
                45% visual similarity · 30% uncertainty · 25% gaps in predicted roofs. Nearby cells may
                move down for wider coverage. Scores are priorities, not probabilities.
              </small>
            )}
          </section>
        )}
        <details>
          <summary>How this survey works</summary>
          <p>
            Each of the 48 cells covers 60 × 60 metres. A browser compares both dates in 64 small patches
            per cell. A second model estimates roof cover. Review starts with roof density. A curator can
            guide future assignments with a confirmed 2025 pin. Every fifth review claim is random.
            Curators approve reported changes before they appear in Confirmed areas. Model outlines stay
            in a separate file.
          </p>
          <p>
            This retrospective pilot makes no changes to public maps. It stores session receipts and
            review decisions on the mission server. No account or location is needed. Once the queue
            empties, the recorded work remains available to inspect.
          </p>
        </details>
      </section>
      <Credits />
      {inspect !== undefined && s && !blinded && (
        <Detail online={online} outlines={outlines} t={s.tiles[inspect]} close={() => view(undefined)} />
      )}
    </>
  )
}
function OtherSite() {
  if (role === 'host')
    return (
      <Landing
        publisher={links.mission}
        selected={links.selected}
        tasks={links.tasks}
        local={localInference}
      />
    )
  return (
    <section className="box intro evidenceIntro">
      <small className="eyebrow">EVIDENCE DESK · PILOT 01</small>
      <h1>What the survey measures</h1>
      <p>
        HIVE compares roof shapes to flag places for human review. We tested roof detection on two
        held-out Christchurch blocks from 2020–21. We have not measured how accurately the system detects
        changes between years.
      </p>
      <div className="evidenceMetrics">
        {[
          ['80.0%', 'Pixel precision'],
          ['75.2%', 'Pixel recall'],
          ['63.3%', 'Intersection over union'],
        ].map(([n, l]) => (
          <div key={l}>
            <strong>{n}</strong>
            {l}
          </div>
        ))}
      </div>
      <a href={links.mission} className="button">
        Open Christchurch mission <ArrowUpRight size={18} />
      </a>
      <Evidence />
      <Credits />
    </section>
  )
}
const hub = links.host
const projects = [
  ['host', 'Volunteer hub', hub],
  ['mission', 'Christchurch', role === 'host' ? new URL(links.tasks.mission).origin : links.mission],
  ['field', 'Pointe-Noire', links.field],
  ['evidence', 'Evidence', links.evidence],
]
function Finder() {
  return (
    <a className="practiceLink" rel="noreferrer" href={hub + '/#match'}>
      Find another task
    </a>
  )
}
function App() {
  const [expanded, expand] = useState(false)
  const [working, setWorking] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  function navigate(e: React.MouseEvent) {
    const link = (e.target as Element).closest('a')
    if (!link) return
    if (
      working &&
      !link.hash.startsWith('#assistant') &&
      !window.confirm(
        'Leave this session? Saved work will stay on the board. Any unfinished task will stop.',
      )
    ) {
      e.preventDefault()
      return
    }
    expand(false)
  }
  const [share, toggle] = useState(false)
  const [ready, setReady] = useState(false)
  const [chat, enable] = useState(!reviewOnly && !room)
  return (
    <>
      <header
        onClickCapture={navigate}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && expanded) {
            expand(false)
            menu.current?.focus()
          }
        }}
      >
        <nav aria-label="HIVE sites">
          <a className="brand" href={hub} rel="noreferrer" aria-label="HIVE home">
            <img width="39" height="39" src="/hive.svg" alt="" />
            <span>HIVE</span>
          </a>
          <button
            className="siteMenu"
            ref={menu}
            aria-controls="sites"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <Menu size={18} />
            Menu
          </button>
          <div id="sites" className={expanded ? 'sites expanded' : 'sites'}>
            {projects.map(([id, name, url]) =>
              id === role ? (
                <span key={id} aria-current="page">
                  {name}
                </span>
              ) : (
                <a key={id} rel="noreferrer" href={url}>
                  {name}
                </a>
              ),
            )}
            <a
              href={hub + '/?practice=' + (role === 'field' ? 'field' : 'mission') + '&guide=1'}
              rel="noreferrer"
            >
              Learn to review
            </a>
          </div>
          {room ? (
            <a href="/">Exit rehearsal</a>
          ) : chat && !ready ? (
            <span className="text" role="status">
              Agent setup
            </span>
          ) : (
            <a className="text" href="#assistant" onClick={() => enable(true)}>
              <MessageCircle size={17} />
              Ask HIVE
            </a>
          )}
          {mission && (
            <button className="invite" onClick={() => toggle(true)}>
              <QrCode size={17} />
              Invite
            </button>
          )}
        </nav>
      </header>
      <main>
        {mission ? (
          params.has('release') && params.get('release') !== 'christchurch-roof-v2' ? (
            <p>Mission changed. Return to the host for a fresh check.</p>
          ) : params.has('mb') && (!Number.isFinite(requestedBudget) || requestedBudget < 5) ? (
            <p>This session needs at least 5 MB. No work started.</p>
          ) : room === 'invalid' ? (
            <p>Invalid rehearsal link. Ask for a new invite.</p>
          ) : (
            <Mission working={setWorking} />
          )
        ) : role === 'field' ? (
          <Field working={setWorking} finder={<Finder />} />
        ) : (
          <OtherSite />
        )}
        {chat && <Assistant onReady={setReady} />}
      </main>
      <footer onClickCapture={navigate}>
        {role === 'field' ? 'HIVE / Field study 02' : 'HIVE / Field study 01'}{' '}
        <a href={links.host}>Host</a>
        <a href={links.evidence}>{role === 'field' ? 'Christchurch evidence' : 'Evidence'}</a>
        <a href="/agent-manifest.json">Manifest</a>
        <a href="/notices.txt">Notices</a>
      </footer>
      {share && <Share close={() => toggle(false)} />}
    </>
  )
}
function Practice({ field }: { field: boolean }) {
  const guided = params.get('guide') === '1'
  const [looking, look] = useState(guided)
  const [step, next] = useState(0)
  const [answer, respond] = useState('')
  const tile = field ? step % 12 : (step * 13 + 43) % 48
  const title = field ? 'Pointe-Noire' : 'Christchurch'
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (guided && answer) heading.current?.focus()
    document.title = 'HIVE · Practice · ' + title
  }, [title, guided, answer])
  return (
    <main className="practice">
      <div className="row">
        <a href="/">← Exit practice</a>
        {role === 'host' && (
          <a href={'/?practice=' + (field ? 'mission' : 'field') + (guided ? '&guide=1' : '')}>
            Switch survey
          </a>
        )}
      </div>
      <section className="panel">
        <small className="eyebrow">
          PRACTICE · {title} · Cell {field ? tile + 1 : label(tile)}
        </small>
        <h1 ref={heading} tabIndex={-1}>
          {guided
            ? answer
              ? '3 of 3 · What happens next'
              : looking
                ? '1 of 3 · Look for a roof'
                : '2 of 3 · Make your choice'
            : 'Try a review'}
        </h1>
        <p>
          Real aerial imagery. Your practice answer stays on this page. No task is reserved or submitted.
        </p>
        {looking && (
          <>
            <p>
              {field
                ? 'Look for straight edges and corners. A shadow alone can be misleading.'
                : 'Find a street in both photos, then compare the roof edges beside it. A different shadow or paint colour alone does not mean a building changed.'}
            </p>
            {!field && <Pair tile={tile} />}
          </>
        )}
        {answer ? (
          <>
            <h2 role="status">Your choice · {answer}</h2>
            <p>
              {answer === 'Unsure'
                ? 'Uncertainty is useful. Shadows, trees or blur can hide a roof.'
                : field
                  ? 'Visibility tells a mapper whether a closer look is useful. One photo cannot establish change.'
                  : 'In a live review, a curator would check your observation against both images before confirming a change.'}
            </p>
            {guided && (
              <>
                <p>
                  Practice complete. In a live review, choosing an answer sends it immediately. Check
                  availability before you start.
                </p>
                <Finder />
              </>
            )}
            <button
              className="primary"
              onClick={() => {
                look(guided)
                next(step + 1)
                respond('')
                heading.current?.focus()
              }}
            >
              Try another cell
            </button>
          </>
        ) : field ? (
          <>
            <p>Can you see a roof in this 2019 photograph?</p>
            <div className="field">
              <div
                role="img"
                aria-label={'Pointe-Noire aerial photo, cell ' + (tile + 1)}
                style={{
                  backgroundImage:
                    role === 'field' ? 'url(/release/atlas.webp)' : 'url(/survey-preview.webp)',
                  backgroundPosition: ((tile % 4) * 100) / 3 + '% ' + Math.floor(tile / 4) * 50 + '%',
                }}
              />
            </div>
            {!looking && (
              <div className="votes">
                {['Roof visible', 'No roof visible', 'Unsure'].map((choice) => (
                  <button key={choice} onClick={() => respond(choice)}>
                    {choice}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : looking ? null : (
          <ReviewTask
            rehearsal
            tile={tile}
            submit={async (value) => {
              if (typeof value === 'string')
                respond(value === 'same' ? 'Same' : value === 'unsure' ? 'Unsure' : 'Changed')
              else if ('mark' in value) respond('Changed · pin at ' + value.mark.x + ', ' + value.mark.y)
            }}
          />
        )}
        {looking && (
          <button
            className="primary"
            onClick={() => {
              look(false)
              heading.current?.focus()
            }}
          >
            Ready to choose
          </button>
        )}
      </section>
      <small>
        {field
          ? 'Open Cities Africa / GFDRR'
          : 'Christchurch City Council / AAM NZ · Environment Canterbury / Aerial Surveys via LINZ'}{' '}
        · <a href="/notices.txt">CC BY 4.0</a>
      </small>
    </main>
  )
}
const practiceAllowed =
  (role === 'host' || role === practice) && (practice === 'field' || practice === 'mission')
createRoot(document.getElementById('root')!).render(
  practiceAllowed ? <Practice field={practice === 'field'} /> : <App />,
)
