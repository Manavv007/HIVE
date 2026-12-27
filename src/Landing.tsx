import { createElement, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MoveHorizontal,
  ScanEye,
  Clock3,
  HardDrive,
  ShieldCheck,
} from 'lucide-react'
import './landing.css'

export function Landing({ publisher, selected }: { publisher: string; selected: string }) {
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
          <h1>
            One minute.
            <br />A clearer map.
          </h1>
          <p>
            {field
              ? 'Look for visible roofs in a single aerial photo. Help mappers find areas where the imagery is clear enough to use.'
              : 'Compare aerial photos from two surveys. Help mappers spot roofs that appeared, disappeared or changed shape.'}
          </p>
          <ul className="terms">
            <li>
              <Clock3 />
              60 seconds
            </li>
            <li>
              <HardDrive />5 MB budget
            </li>
            <li>
              <ScanEye />
              By eye
            </li>
          </ul>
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
        <div className="picker" ref={picker}>
          {createElement('hive-missions', { 'data-host': 'true' })}
          <a className="practiceLink" href={'/?practice=' + (field ? 'field' : 'mission')}>
            Try a practice review · No key or submission
          </a>
        </div>
      </section>
      <div className="trustStrip">
        <ShieldCheck size={21} />
        <span>Review without an account or API key. Only you can start a session.</span>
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
