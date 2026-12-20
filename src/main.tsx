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
  MessageCircle,
  Download,
  ShieldCheck,
  X,
  Activity,
  QrCode,
  Grid2X2,
  MapPin,
  MoveHorizontal,
  Square,
} from 'lucide-react'
import { Session, label, post, type Mode, type Tile, type Snapshot, type Progress } from './session'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'

const { role, links } = await import(/* @vite-ignore */ String('/config.js'))
const params = new URLSearchParams(location.search)
const requestedTime = Number(params.get('seconds'))
const requestedBudget = Number(params.get('mb'))
const reviewOnly = requestedBudget === 5
const mission = role === 'mission'
function Assistant() {
  const [status, set] = useState('Loading browser agents…')
  useEffect(() => {
    let mounted = true
    import(/* @vite-ignore */ String('/runtime/index.js'))
      .then(async ({ boot }) => {
        if (!mounted) return
        await boot('#agent-app', {
          originUrl: location.origin,
          sandboxWorkerUrl: location.origin + '/runtime/sandbox-worker.js',
        })
        set('Browser agents ready')
      })
      .catch(() => set('Agent runtime unavailable. Direct participation still works.'))
    return () => {
      mounted = false
    }
  }, [])
  return (
    <section id="assistant" className="box">
      <div className="row">
        <h2>Ask HIVE</h2>
        <small>{status}</small>
      </div>
      <p>
        Choose your inference provider in settings. It receives your messages and tool results and may
        charge for usage. Chat is optional. Only you can start a contribution.
      </p>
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
    ref.current?.showModal()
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
  const url = location.origin + '/'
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
      and combined under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
    </p>
  )
}
function Crop({ tile, year }: { tile: number; year: string }) {
  return (
    <figure>
      <div
        className="crop"
        style={{
          backgroundImage: 'url(/data/' + year + '.webp)',
          backgroundPosition: ((tile % 8) / 7) * 100 + '% ' + (Math.floor(tile / 8) / 5) * 100 + '%',
        }}
      />
      <figcaption>{year === 'before' ? '2015–16' : '2025'}</figcaption>
    </figure>
  )
}
function Pair({ tile }: { tile: number }) {
  return (
    <div className="pair">
      <Crop year="before" tile={tile} />
      <Crop year="after" tile={tile} />
    </div>
  )
}
function MapView({ s, inspect, focus }: { s?: Snapshot; inspect: (t: number) => void; focus?: number }) {
  const [split, setSplit] = useState(43)
  const [grid, toggle] = useState(false)
  return (
    <section className="mapbox">
      <div className="scene">
        <img src="/data/after.webp" width="1024" height="768" alt="2025 aerial survey of Christchurch" />
        {!grid && (
          <>
            <img
              src="/data/before.webp"
              width="1024"
              height="768"
              alt="Earlier survey, 2015–16"
              style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
            />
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
        {grid && (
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
          {grid ? (
            <>
              <Layers3 size={16} /> Select a cell for evidence
            </>
          ) : (
            <>
              <MoveHorizontal size={17} /> Drag to compare
            </>
          )}
        </span>
        <button className="text" onClick={() => toggle(!grid)}>
          <Grid2X2 size={16} />
          {grid ? 'Compare years' : 'Inspect grid'}
        </button>
      </div>
    </section>
  )
}
function Detail({ t, close }: { t: Tile; close: () => void }) {
  const [message, set] = useState('')
  return (
    <Modal close={close} title={'Cell ' + label(t.tile)}>
      <Pair tile={t.tile} />
      <p>
        60 × 60 m · Change score {t.score ?? 'unavailable'} · Review {t.vote ?? 'open'} · Decision{' '}
        {t.verdict ?? 'pending'}
      </p>
      <p>
        Higher scores suggest visible differences. Trees, shadows and road works can also cause them.
        Each score is checked against an offline CPU run.
      </p>
      {t.reviewId && <small>Receipt {t.reviewId}</small>}
      {t.reviewId && t.vote !== 'unsure' && (
        <details>
          <summary>Curator decision</summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const data = new FormData(form)
              try {
                await post(
                  'decide',
                  { id: t.reviewId, verdict: data.get('verdict') },
                  String(data.get('key')),
                )
                set('Decision recorded')
                form.reset()
              } catch (e) {
                set((e as Error).message)
              }
            }}
          >
            <p>
              Confirming a change makes it a reference for similar cells. Only confirmed change areas
              appear in the export.
            </p>
            <select aria-label="Decision" name="verdict">
              <option>confirmed</option>
              <option>rejected</option>
              <option>pending</option>
            </select>
            <input
              type="password"
              placeholder="Curator key"
              aria-label="Curator key"
              name="key"
              required
              autoComplete="off"
            />
            <button className="button">Save decision</button>
            <p role="status">{message}</p>
          </form>
        </details>
      )}
    </Modal>
  )
}
function Mission() {
  const [s, set] = useState<Snapshot>()
  const [online, connect] = useState(false)
  const [mode, select] = useState<Mode>('review')
  const [seconds, time] = useState([30, 60, 180].includes(requestedTime) ? requestedTime : 60)
  const [p, progress] = useState<Progress>()
  const [now, tick] = useState(Date.now)
  const [inspect, view] = useState<number>()
  const active = p && !p.finished
  const run = useRef<Session | null>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (active !== undefined && innerWidth < 881) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  useEffect(() => {
    const events = new EventSource('/api/events')
    events.onmessage = (e) => {
      set(JSON.parse(e.data))
      connect(true)
    }
    events.onerror = () => connect(false)
    const stop = () => run.current?.stop('Stopped when the page was hidden or disconnected')
    const visibility = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('offline', stop)
    window.addEventListener('pagehide', stop)
    return () => {
      events.close()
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
  const start = () => {
    if (active || document.hidden || (reviewOnly && mode === 'compute')) return
    tick(Date.now())
    run.current = new Session(mode, seconds, progress)
  }
  return (
    <>
      <div className="title row">
        <div>
          <small className="eyebrow">
            <MapPin size={14} /> FIELD STUDY 01 <b>/</b> NEW ZEALAND
          </small>
          <h1>Christchurch</h1>
        </div>
        <span className="live">
          <i className={online ? 'on' : ''} />
          {online ? 'Live queue' : 'Reconnecting'}
        </span>
      </div>
      <div className="layout">
        <MapView s={s} inspect={view} focus={p?.task?.tile} />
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
                  ? 'Loads ~16 MB of software. Sends model scores to this mission. May increase power use.'
                  : 'Sends your choices to this mission for curator review.'}{' '}
                Stops if hidden. Budget covers session assets, excluding network overhead.
              </div>
              <button className="primary" disabled={!online || !s?.open[mode]} onClick={start}>
                {online && !s?.open[mode]
                  ? 'No open tasks'
                  : mode === 'review'
                    ? 'Start reviewing'
                    : 'Start computing'}
                <ArrowRight size={20} />
              </button>
            </>
          ) : p.finished ? (
            <>
              <ShieldCheck size={35} />
              <h2>{p.count} recorded</h2>
              <p role="status">{p.message}</p>
              {p.receipt && <small>Last receipt · {p.receipt.slice(0, 12)}</small>}
              <p>Accepted work stays on the board. An interrupted upload may have arrived.</p>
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
                  {mode.toUpperCase()} / {p.count} RECORDED
                </small>
                <strong>{Math.max(0, Math.ceil((p.ends - now) / 1000))}s</strong>
              </div>
              <h2>{p.task ? 'Cell ' + label(p.task.tile) : 'Working…'}</h2>
              {p.task && <Pair tile={p.task.tile} />}
              {mode === 'review' && p.task ? (
                <>
                  <p>Has a roof appeared, disappeared or changed shape? Ignore trees and shadows.</p>
                  <div className="votes">
                    {(['change', 'same', 'unsure', 'skip'] as const).map((v) => (
                      <button disabled={p.busy} key={v} onClick={() => run.current?.submit(v)}>
                        {{ change: 'Changed', same: 'Same', unsure: 'Unsure', skip: 'Skip & end' }[v]}
                      </button>
                    ))}
                  </div>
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
          <a className="text" download="hive-review-areas.geojson" href="/api/export">
            <Download size={16} />
            Confirmed areas
          </a>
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
        <div className="strip">
          {tiles.map((t) => (
            <button
              key={t.tile}
              onClick={() => view(t.tile)}
              title={label(t.tile)}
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
            />
          ))}
        </div>
        <div className="legend">
          <span>Open</span>
          <span>Active</span>
          <span>Computed</span>
          <span>Reviewed</span>
          <span>Confirmed</span>
        </div>
        {!!s?.quarantined && <p>{s.quarantined} mismatched result(s) quarantined.</p>}
        {!!seeds.length && (
          <p>
            Next in review · Appearance similarity to a confirmed change and model scores influence
            priority. Every fifth assignment samples the remaining queue.
            {s?.reviewOrder.slice(0, 3).map((i) => (
              <button key={i} className="text" onClick={() => view(i)}>
                {label(i)} · {tiles[i].similarity}% similar
              </button>
            ))}
          </p>
        )}
        <details>
          <summary>How this survey works</summary>
          <p>
            Each of the 48 cells covers 60 × 60 metres. A browser compares both dates in 64 small patches
            per cell. The numerical check only tests consistency. A curator inspects volunteer reports
            before any changed area can be exported. Exported cells mark places to investigate, not
            precise building outlines.
          </p>
          <p>
            This retrospective pilot makes no changes to public maps. It stores session receipts and
            review decisions on the mission server. No account or location is needed. Once the queue
            empties, the recorded work remains available to inspect.
          </p>
        </details>
      </section>
      <Credits />
      {inspect !== undefined && s && <Detail t={s.tiles[inspect]} close={() => view(undefined)} />}
    </>
  )
}
function OtherSite() {
  const host = role === 'host'
  return (
    <section className="box intro">
      <small className="eyebrow">{host ? 'CAMPUS HOST · EXAMPLE' : 'EVIDENCE DESK · PILOT 01'}</small>
      <h1>{host ? 'Help map a changing city.' : 'What the survey measures'}</h1>
      <p>
        {host
          ? 'Have a minute between classes? Compare aerial photos of Christchurch, or let your browser find changes. Ask the guide to check available tasks before you decide.'
          : 'A small logistic model looks for visual differences in two surveys. Its inputs include colour, texture and differences across years. A matching CPU result verifies the computation only. No roof accuracy benchmark has been established.'}
      </p>
      <a href={links.mission} className="button">
        Open Christchurch mission <ArrowUpRight size={18} />
      </a>
      {!host && <Credits />}
    </section>
  )
}
function App() {
  const [share, toggle] = useState(false)
  return (
    <>
      <header>
        <nav>
          <a className="brand" href="/">
            <img width="39" height="39" src="/hive.svg" alt="" />
            HIVE
          </a>
          <span className="navlabel">
            {mission ? 'Mission control' : role === 'host' ? 'Campus host' : 'Evidence'}
          </span>
          <a className="text" href="#assistant">
            <MessageCircle size={17} />
            Ask HIVE
          </a>
          {mission && (
            <button className="invite" onClick={() => toggle(true)}>
              <QrCode size={17} />
              Invite
            </button>
          )}
        </nav>
      </header>
      <main>
        {mission ? <Mission /> : <OtherSite />}
        <Assistant />
      </main>
      <footer>
        HIVE / Field study 01 <a href={links.host}>Host</a>
        <a href={links.evidence}>Evidence</a>
        <a href="/agent-manifest.json">Manifest</a>
      </footer>
      {share && <Share close={() => toggle(false)} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
