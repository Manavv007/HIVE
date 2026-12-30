import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'

type Site = 'mission' | 'field'
type Work = 'review' | 'compute'
type Limits = { mb: number; seconds?: number; cpu?: boolean }
type Tool = {
  name: string
  effect: string
  execute: (limits: Limits) => Promise<{
    fits: string[]
    modes: Record<string, string>
    reviewMB: number
    eligibleBySite: Record<Site, Work[]>
  }>
}
export async function budget(limits: Limits) {
  const { registerActions } = await import(/* @vite-ignore */ String('/actions.js'))
  const tools: Tool[] = []
  registerActions({ register: (tool: Tool) => tools.push(tool) })
  const tool = tools.find((t) => t.name === 'estimate_budget' && t.effect === 'read')
  if (!tool) throw Error()
  return tool.execute(limits)
}
const names = { mission: 'Christchurch', field: 'Pointe-Noire' }
type Report = { site: Site; open: Record<Work, number>; issued: number }
async function read(site: Site, target: string, signal: AbortSignal): Promise<Report> {
  const url = new URL(target)
  const r = await fetch(url.origin + '/api/availability', {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    redirect: 'error',
    signal,
  })
  if (!r.ok) throw Error()
  const { release, issued, open } = await r.json()
  if (
    release !== url.searchParams.get('release') ||
    !Number.isSafeInteger(issued) ||
    issued > Date.now() + 2000 ||
    issued <= Date.now() - 30000 ||
    ![open.review, open.compute].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000)
  )
    throw Error()
  return { site, open, issued }
}
type Result = {
  reports: (Report | { site: Site })[]
  until: number
  pick?: { site: Site; mode: Work; url: string; count: number; duration: number }
}
export function TaskMatch({
  tasks,
  field,
  selected,
}: {
  tasks: Record<Site | 'compute', string>
  field: boolean
  selected: string
}) {
  const [time, setTime] = useState('60'),
    [data, setData] = useState('5'),
    [cpu, setCpu] = useState(false)
  const [result, show] = useState<Result>(),
    [busy, lock] = useState(false),
    [note, say] = useState('')
  const active = useRef<AbortController | null>(null)
  const seconds = Number(time),
    mb = Number(data)
  const sites: Site[] = seconds < 60 ? ['mission'] : field ? ['field', 'mission'] : ['mission', 'field']
  const reason =
    !time || !data || seconds < 0 || mb < 0 || mb > 100000
      ? 'Enter a time and a data limit between 0 and 100,000 MB.'
      : seconds < 30
        ? 'The shortest task needs 30 seconds. Try untimed practice.'
        : mb < 5
          ? 'Review needs 5 MB of task data. No site contacted.'
          : ''
  function reset() {
    active.current?.abort()
    active.current = null
    lock(false)
    show(undefined)
    say('')
  }
  useEffect(() => {
    reset()
    return () => active.current?.abort()
  }, [field])
  useEffect(() => {
    const useLimits = (e: Event) => {
      const limits = (e as CustomEvent<Limits>).detail
      reset()
      setData(String(limits.mb))
      if (limits.seconds !== undefined) setTime(String(limits.seconds))
      setCpu(false)
    }
    window.addEventListener('hive-use-limits', useLimits)
    return () => window.removeEventListener('hive-use-limits', useLimits)
  }, [])
  function expire() {
    show(undefined)
    say('Counts expired. Check again for current work.')
  }
  useEffect(() => {
    if (!result?.until) return
    const timer = setTimeout(expire, Math.max(0, result.until - Date.now()))
    return () => clearTimeout(timer)
  }, [result])
  async function compare() {
    if (reason || active.current) return
    reset()
    const controller = new AbortController()
    active.current = controller
    lock(true)
    try {
      const { eligibleBySite } = await budget({ seconds, mb, cpu })
      if (controller.signal.aborted) return
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6500)])
      const reports = await Promise.all(
        sites.map((site) => read(site, tasks[site], signal).catch(() => ({ site }))),
      )
      if (controller.signal.aborted) return
      const live = reports.filter((r): r is Report => 'open' in r && r.issued + 30000 > Date.now())
      const until = live.length ? Math.min(Date.now() + 30000, ...live.map((r) => r.issued + 30000)) : 0
      const output: Result = {
        reports: reports.map((r) => (live.some((l) => l.site === r.site) ? r : { site: r.site })),
        until,
      }
      for (const mode of (cpu ? ['compute', 'review'] : ['review']) as Work[]) {
        const match = live.find((r) => eligibleBySite[r.site].includes(mode) && r.open[mode] > 0)
        if (!match) continue
        const duration = match.site === 'field' ? 60 : seconds >= 180 ? 180 : seconds >= 60 ? 60 : 30
        const url = new URL(tasks[mode === 'compute' ? 'compute' : match.site])
        url.searchParams.set('seconds', String(duration))
        output.pick = { site: match.site, mode, url: url.href, count: match.open[mode], duration }
        break
      }
      show(output)
    } catch {
      if (!controller.signal.aborted)
        say('The budget tool is unavailable. Try the single project check below.')
    } finally {
      if (active.current === controller) {
        lock(false)
        active.current = null
      }
    }
  }
  const pick = result?.pick
  const why =
    pick?.mode === 'compute'
      ? 'You opted into CPU checks and have enough data.'
      : cpu && mb < 50
        ? 'CPU checks need 50 MB. Photo review fits your limit.'
        : cpu
          ? 'No open CPU check was verified. Review is available instead.'
          : seconds < 60
            ? 'Only Christchurch offers a 30-second review.'
            : result?.reports.every((r) => 'open' in r && r.open.review > 0)
              ? 'Both fit. Your previewed project comes first.'
              : 'This is the only review we could verify for your limits.'
  return (
    <section className="match" id="match" aria-label="Find my task">
      <div>
        <h2>Find my task</h2>
        <p>How much time and data can you spare? Allow extra for page loads and chat.</p>
        <div className="matchInputs">
          <label>
            Seconds
            <input
              type="number"
              min="0"
              value={time}
              onChange={(e) => {
                reset()
                setTime(e.target.value)
              }}
            />
          </label>
          <label>
            Task data (MB)
            <input
              type="number"
              min="0"
              max="100000"
              step="any"
              value={data}
              onChange={(e) => {
                reset()
                setData(e.target.value)
              }}
            />
          </label>
        </div>
        <label className="cpuChoice">
          <input
            type="checkbox"
            checked={cpu}
            onChange={(e) => {
              reset()
              setCpu(e.target.checked)
            }}
          />
          Prefer my CPU if possible (50 MB)
        </label>
        <p>
          {reason ||
            'Check public counts at ' +
              sites.map((s) => names[s]).join(' and ') +
              '. This check sends no preferences or chat. No work starts.'}
        </p>
        <button className="button" disabled={!!reason || busy} onClick={compare}>
          {busy ? 'Checking…' : 'Check and recommend'}
        </button>
        {!reason && (
          <a
            className="practiceLink"
            href="#assistant"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('hive-draft', {
                  detail:
                    'I have ' +
                    seconds +
                    ' seconds and ' +
                    mb +
                    ' MB for task files. ' +
                    (cpu ? 'I can offer my CPU. ' : 'I want image review only. ') +
                    'Which tasks are open?',
                }),
              )
            }
          >
            Draft a question for AI · {selected === 'field' ? names.field : names.mission}
          </a>
        )}
      </div>
      <div className="recommend" aria-live="polite">
        {busy ? (
          <p>Checking {sites.map((s) => names[s]).join(' and ')}…</p>
        ) : !result ? (
          <>
            <strong>{note || 'How HIVE chooses'}</strong>
            <p>
              The guide’s budget tool checks what fits. We check live openings only when you ask. If both
              reviews fit, the previewed project comes first. Counts expire in 30 seconds.
            </p>
            {seconds < 60 && <p>Pointe-Noire needs a full minute.</p>}
          </>
        ) : (
          <>
            {pick ? (
              <>
                <small className="eyebrow">
                  <CheckCircle2 size={16} /> {names[pick.site]} · {pick.count} open
                </small>
                <h3>
                  {pick.mode === 'compute'
                    ? 'Run roof checks on your CPU'
                    : pick.site === 'field'
                      ? 'Look for a visible roof'
                      : 'Compare two aerial photos'}
                </h3>
                <p>
                  {pick.duration} seconds ·{' '}
                  {pick.mode === 'compute'
                    ? '50 MB · Uses CPU and battery'
                    : '5 MB · By eye, no GPU needed'}
                </p>
                <p>
                  {pick.mode === 'compute'
                    ? 'Your browser will flag areas for a closer look.'
                    : pick.site === 'field'
                      ? 'Help identify clear photos for mapping.'
                      : 'Help mappers spot possible changes in roof shape.'}
                </p>
                <p>{why}</p>
                <a
                  className="button"
                  href={pick.url}
                  referrerPolicy="no-referrer"
                  onClick={(e) => {
                    if (Date.now() >= result.until) {
                      e.preventDefault()
                      expire()
                    }
                  }}
                >
                  Open {pick.mode === 'compute' ? 'compute' : 'review'} <ArrowRight size={17} />
                </a>
                <p>Press Start there when ready. No spot is reserved.</p>
              </>
            ) : (
              <strong>
                {!result.until
                  ? 'Could not verify availability. Try again.'
                  : result.reports.some((r) => !('open' in r))
                    ? 'No match verified. One project could not be checked.'
                    : 'No matching public tasks are open right now.'}
              </strong>
            )}
            <ul aria-label="Public counts checked without an AI call">
              {result.reports.map((r) => (
                <li key={r.site}>
                  {names[r.site]} ·{' '}
                  {'open' in r
                    ? r.open.review +
                      ' reviews' +
                      (r.site === 'mission' ? ' · ' + r.open.compute + ' CPU checks' : '') +
                      ' · ' +
                      new Date(r.issued).toLocaleTimeString()
                    : 'availability unknown'}
                </li>
              ))}
            </ul>
          </>
        )}
        {(reason || (result && !pick)) && (
          <a className="practiceLink" href={'/?practice=' + (field ? 'field' : 'mission')}>
            Practice without submitting
          </a>
        )}
      </div>
    </section>
  )
}
export function BudgetReceipt() {
  const [limits, set] = useState<Limits>()
  useEffect(() => {
    const receive = (e: Event) => set((e as CustomEvent<Limits>).detail)
    window.addEventListener('hive-budget-used', receive)
    return () => window.removeEventListener('hive-budget-used', receive)
  }, [])
  if (!limits) return null
  return (
    <aside className="budgetReceipt">
      <strong>
        Last guide check · {limits.mb} MB
        {limits.seconds != null ? ' · ' + limits.seconds + ' seconds' : ''}
      </strong>
      <a
        href="#match"
        onClick={() => window.dispatchEvent(new CustomEvent('hive-use-limits', { detail: limits }))}
      >
        Use these limits in Find my task
      </a>
    </aside>
  )
}
