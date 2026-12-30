import { createElement, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MoveHorizontal,
  ScanEye,
  Cpu,
  MessageCircle,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react'
import './landing.css'

export function Landing({
  publisher,
  selected,
  tasks,
  local,
}: {
  publisher: string
  selected: string
  tasks: Record<'field' | 'mission' | 'compute', string>
  local: boolean
}) {
  const [field, choose] = useState(selected === 'field')
  const [split, slide] = useState(51)
  const picker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = picker.current!
    const change = (e: Event) => choose((e as CustomEvent).detail === 'field')
    node.addEventListener('hive-survey', change)
    void import(/* @vite-ignore */ String('/embed.js'))
    return () => node.removeEventListener('hive-survey', change)
  }, [])
  return (
    <>
      <section className="landing" aria-label="Choose a mapping task">
        <div className="pitch">
          <small className="eyebrow">
            <span /> COMMUNITY MAPPING
          </small>
          <h1>Help keep maps up to date.</h1>
          <p>
            {field
              ? 'Can you spot a roof in this aerial photo? Help mapping teams decide where the view is clear enough to use.'
              : 'Buildings appear, expand and disappear. Compare two aerial photos to help mapping teams decide where to check for changes.'}
          </p>
          <div className="ways" role="group" aria-label="How would you like to help?">
            <a href={tasks[field ? 'field' : 'mission']} referrerPolicy="no-referrer">
              <ScanEye />
              <span>
                Review aerial photos
                <small>{field ? 'Pointe-Noire' : 'Christchurch'} · 1 min · 5 MB</small>
              </span>
              <ArrowRight />
            </a>
            <a href={tasks.compute} referrerPolicy="no-referrer">
              <Cpu />
              <span>
                Share computing power<small>Christchurch · Your CPU · 50 MB</small>
              </span>
              <ArrowRight />
            </a>
            <a href="#assistant" onClick={() => document.getElementById('budget-draft')?.click()}>
              <MessageCircle />
              <span>
                Let AI find a task for me
                <small>
                  {selected === 'field' ? 'Pointe-Noire' : 'Christchurch'} ·{' '}
                  {local ? 'Local model' : 'Model key required'}
                </small>
              </span>
              <ArrowRight />
            </a>
          </div>
          <small className="limits">Budgets cover task files. Page loads and chat use extra data.</small>
        </div>
        <div className="surveyPreview">
          <div className="scene">
            {field ? (
              <img src="/survey-preview.webp" alt="Pointe-Noire roofs in the 2019 aerial survey" />
            ) : (
              <>
                <img src="/data/after.webp" alt="Christchurch in 2025" />
                <img
                  src="/data/before.webp"
                  alt="The same Christchurch streets in 2015–16"
                  style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
                />
                <div className="divider" style={{ left: split + '%' }}>
                  <span>
                    <ChevronLeft size={17} />
                    <ChevronRight size={17} />
                  </span>
                </div>
                <input
                  aria-label="Compare Christchurch surveys"
                  type="range"
                  min="0"
                  max="100"
                  value={split}
                  aria-valuetext={split + '% earlier imagery, ' + (100 - split) + '% newer imagery'}
                  onChange={(e) => slide(+e.target.value)}
                />
              </>
            )}
            <span className="year left">{field ? '2019' : '2015–16'}</span>
            {!field && <span className="year right">2025</span>}
          </div>
          <div className="previewLabel">
            <strong>
              <MapPin size={16} />
              {field ? 'Pointe-Noire, CG' : 'Christchurch, NZ'}
            </strong>
            {field ? (
              <small>Single survey</small>
            ) : (
              <small>
                <MoveHorizontal size={16} />
                Drag to compare
              </small>
            )}
          </div>
          <div className="creditLine">
            {field
              ? 'Open Cities Africa / GFDRR'
              : 'Christchurch City Council / AAM NZ · Environment Canterbury / Aerial Surveys via LINZ'}{' '}
            · <a href="/notices.txt">CC BY 4.0</a>
          </div>
        </div>
      </section>
      <section className="explore" aria-label="Find open tasks">
        <div>
          <h2>Check for open tasks</h2>
          <p>
            Choose a project to preview its photos above. Check how many reviews are available or
            practice without sending an answer.
          </p>
        </div>
        <div className="picker" ref={picker}>
          {createElement('hive-missions', { 'data-host': 'true' })}
          <a className="practiceLink" href={'/?practice=' + (field ? 'field' : 'mission')}>
            Try a practice review · No key or submission
          </a>
        </div>
      </section>
      <div className="trustStrip">
        <ShieldCheck size={21} />
        <span>No account or key needed for review or compute. You decide when to start.</span>
        <a href={publisher}>
          Open default publisher <ArrowUpRight size={15} />
        </a>
      </div>
    </>
  )
}

type BudgetTool = {
  name: string
  effect: string
  execute: (input: {
    mb: number
  }) => Promise<{ fits: string[]; modes: Record<string, string>; reviewMB: number }>
}

export function BudgetCheck({ selected }: { selected: string }) {
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  async function check(mb: number) {
    setBusy(true)
    setAnswer('Checking your budget…')
    try {
      const { registerActions } = await import(/* @vite-ignore */ String('/actions.js'))
      const tools: BudgetTool[] = []
      registerActions({ register: (tool: BudgetTool) => tools.push(tool) })
      const tool = tools.find((t) => t.name === 'estimate_budget' && t.effect === 'read')
      if (!tool) throw Error()
      const { fits, modes, reviewMB } = await tool.execute({ mb })
      setAnswer(
        mb +
          ' MB · ' +
          (fits.length
            ? fits
                .map((mode, i) =>
                  i ? modes[mode][0].toLowerCase() + modes[mode].slice(1) : modes[mode],
                )
                .join(' Or ')
            : 'Review needs at least ' + reviewMB + ' MB.'),
      )
    } catch {
      setAnswer('The budget tool is unavailable. You can still use the task finder above.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="budgetCheck" aria-label="Local budget check">
      <strong>Try the guide’s budget tool without a key</strong>
      <p>
        Choose a data limit for {selected === 'field' ? 'Pointe-Noire' : 'Christchurch'}. This runs in
        your browser without contacting the publisher or a model.
      </p>
      <div className="suggestions">
        {[1, 5, 50].map((mb) => (
          <button type="button" key={mb} disabled={busy} onClick={() => check(mb)}>
            Try {mb} MB
          </button>
        ))}
      </div>
      <div role="status">{answer}</div>
      {answer && !busy && (
        <small>Eligibility only. Use “View open tasks” above to check availability.</small>
      )}
    </section>
  )
}
