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
