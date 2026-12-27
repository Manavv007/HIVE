import { Impact } from './Impact'
import { useEffect, useState } from 'react'
import { Download, MapPin, ShieldCheck } from 'lucide-react'
import { label, post, type Tile, type Snapshot } from './session'
import replay from '../geo/roof/ranking.json'
import results from '../geo/roof/results.json'
import assets from '../public/data/pack.json'

export function Decisions({ t }: { t: Tile }) {
  const [message, set] = useState('')
  const [history, update] = useState<
    {
      seq: number
      enabled?: number
      verdict: string
      finding: string | null
      reason: string
      created: number
    }[]
  >([])
  const [revision, seen] = useState(t.revision)
  const [saving, save] = useState(false)
  const stale = revision !== t.revision
  useEffect(() => {
    if (!t.reviewId) return
    const controller = new AbortController()
    fetch('/api/receipts/' + t.reviewId, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((data) => {
        if (!controller.signal.aborted) update(data.history)
      })
      .catch(() => {
        if (!controller.signal.aborted) set('History unavailable. Reopen this cell.')
      })
    return () => controller.abort()
  }, [t.reviewId, t.revision])
  if (!t.reviewId) return null
  return (
    <>
      <small>Report {t.reviewId}</small>
      {history.length > 0 && (
        <ol className="rulings">
          {history.map((d) => (
            <li key={d.seq}>
              <strong>{d.finding ?? d.verdict}</strong> · {d.reason}{' '}
              {d.enabled ? '· follow-up enabled' : ''} · {new Date(d.created).toLocaleString()}
            </li>
          ))}
        </ol>
      )}
      <details>
        <summary>Curator decision</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget,
              data = new FormData(form)
            const choice = data.get('decision')
            const confirmed = choice === 'change' || choice === 'same'
            save(true)
            try {
              const ack = await post(
                'decide',
                {
                  id: t.reviewId,
                  revision,
                  verdict: confirmed ? 'confirmed' : choice,
                  finding: confirmed ? choice : undefined,
                  reason: data.get('reason'),
                  follow: choice === 'change' && data.has('follow'),
                },
                String(data.get('key')),
              )
              seen(ack.revision)
              set('Decision recorded')
            } catch (e) {
              set((e as Error).message)
            } finally {
              ;(form.elements.namedItem('key') as HTMLInputElement).value = ''
              save(false)
            }
          }}
        >
          <p>
            Choose your finding after comparing the photos. The original vote stays in the history.
            Returning a report to pending removes it from confirmed exports.
          </p>
          <label>
            Decision
            <select
              aria-label="Decision"
              name="decision"
              defaultValue={t.finding ?? (t.vote === 'unsure' ? 'pending' : t.vote)}
            >
              <option value="change">Confirm roof change</option>
              <option value="same">Confirm no change</option>
              <option value="rejected">Reject the report</option>
              <option value="pending">Return to pending</option>
            </select>
          </label>
          <label>
            Reason
            <select name="reason">
              <option value="visual">Visual comparison</option>
              <option value="structure">Roof outline</option>
              <option value="shadow">Shadows or vegetation</option>
              <option value="alignment">Image alignment</option>
              <option value="unclear">Insufficient evidence</option>
            </select>
          </label>
          {t.mark?.year === 'after' && t.computeId && (
            <label className="follow">
              <input type="checkbox" name="follow" defaultChecked={t.follow} />
              Use this 2025 correction to guide new assignments
              <small>
                Experimental. Only applies to confirmed changes. Clear and save to remove this influence.
              </small>
            </label>
          )}
          <input
            aria-label="Curator key"
            placeholder="Curator key"
            name="key"
            type="password"
            autoComplete="off"
            required
          />
          <button className="button" disabled={saving || stale}>
            Save decision
          </button>
          <p role="status">{stale ? 'Decision changed. Reopen this cell before editing.' : message}</p>
        </form>
      </details>
    </>
  )
}

export function Inbox({ s, inspect }: { s: Snapshot; inspect: (tile: number) => void }) {
  const pending = s.tiles.filter((t) => t.reviewId && t.verdict === 'pending')
  const [message, set] = useState('')
  return (
    <section className="inbox">
      <div className="row">
        <h3>
          Review inbox <span>{pending.length} pending</span>
        </h3>
        <a className="text" download="hive-points.geojson" href="/api/points">
          <MapPin size={16} /> Reported points
        </a>
      </div>
      {pending.length > 0 && (
        <div className="reports">
          {pending.map((t) => (
            <button key={t.tile} onClick={() => inspect(t.tile)}>
              <b>{label(t.tile)}</b>
              {t.vote}
              {t.mark && <MapPin size={15} />}
            </button>
          ))}
        </div>
      )}
      <p>
        Open a report to compare the surveys. A pin records where the reviewer looked. Only pins in
        confirmed change areas are exported.
      </p>
      <details>
        <summary>Download evidence for verification</summary>
        <p>
          Curators can save a snapshot of receipts, decisions and GeoJSON for offline checks. It includes
          submitted masks and excludes session credentials. Candidate polygons require all 48 checks.
        </p>
        <form
          className="bundle"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = e.currentTarget
            const key = String(new FormData(form).get('key'))
            form.reset()
            try {
              const data = await post('audit', {}, key)
              const link = document.createElement('a')
              link.href = URL.createObjectURL(
                new Blob([JSON.stringify(data)], { type: 'application/json' }),
              )
              link.download = 'hive-audit.json'
              link.click()
              setTimeout(() => URL.revokeObjectURL(link.href), 30000)
              set('Snapshot prepared')
            } catch (e) {
              set((e as Error).message)
            }
          }}
        >
          <input
            name="key"
            type="password"
            placeholder="Curator key"
            aria-label="Evidence key"
            required
            autoComplete="off"
          />
          <button className="button">
            <Download size={16} /> Save snapshot
          </button>
        </form>
        <p role="status">{message}</p>
      </details>
    </section>
  )
}

export function Evidence() {
  const [summary, show] = useState<string>()
  const { pixel, object } = results.hive.pooled
  return (
    <section className="proof">
      <div className="measurements">
        {[
          ['Pixel precision', pixel.precision],
          ['Pixel recall', pixel.recall],
          ['Pixel IoU', pixel.iou],
          ['Object precision', object.precision],
        ].map(([title, v]) => (
          <div key={title}>
            <small>{title}</small>
            <strong>{(100 * Number(v)).toFixed(1)}%</strong>
          </div>
        ))}
      </div>
      <p>
        The model matched {object.matched} of {object.reference} reference buildings among{' '}
        {object.predicted} proposed regions. A match requires at least 50% intersection over union.
        Merged roofs and small fragments can distort individual building counts.
      </p>
      <Impact />
      <Replay />
      <h2>
        <ShieldCheck size={22} /> Inspect an evidence snapshot
      </h2>
      <p>
        Choose a curator’s JSON file. The browser checks links between reports, decisions and exports on
        this device. Use the Python verifier for model replay and geometry checks.
      </p>
      <input
        type="file"
        aria-label="Evidence snapshot"
        accept=".json"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          if (!file) return
          try {
            if (file.size > 16000000) throw Error()
            const data = JSON.parse(await file.text())
            if (
              data.schema !== 'hive-audit-1' ||
              data.assets['roof.onnx'].sha256 !== assets['roof.onnx'].sha256
            )
              throw Error()
            const reports = new Map<string, number>(),
              compute = new Set<string>(),
              confirmed = new Map<string, number>(),
              points = new Set<string>()
            const seen = new Set<string>(),
              slots = new Set<string>()
            for (const r of data.receipts) {
              if (!r.id || seen.has(r.id) || !Number.isInteger(r.tile) || r.tile < 0 || r.tile >= 48)
                throw Error()
              seen.add(r.id)
              if (r.status === 'quarantined' && r.mode === 'compute') continue
              const slot = r.mode + ':' + r.tile
              if (r.status !== 'recorded' || slots.has(slot) || !['compute', 'review'].includes(r.mode))
                throw Error()
              slots.add(slot)
              if (r.mode === 'compute') compute.add(r.id)
              else {
                reports.set(r.id, r.tile)
                if (r.value.mark) points.add(r.id)
              }
            }
            for (const [index, d] of data.decisions.entries()) {
              if (d.seq !== index + 1) throw Error()
              if (!reports.has(d.id)) throw Error()
              if (d.verdict === 'confirmed' && d.finding === 'change') confirmed.set(d.id, d.seq)
              else confirmed.delete(d.id)
            }
            for (const [layer, pins] of [
              [data.areas, false],
              [data.points, true],
            ] as const) {
              const needed = new Set([...confirmed.keys()].filter((id) => !pins || points.has(id)))
              for (const f of layer.features) {
                const p = f.properties
                if (
                  !needed.delete(p.receipt) ||
                  reports.get(p.receipt) !== p.tile ||
                  confirmed.get(p.receipt) !== p.decision
                )
                  throw Error()
              }
              if (needed.size) throw Error()
            }
            if ((compute.size === 48) !== Boolean(data.candidates)) throw Error()
            for (const f of data.candidates?.features ?? [])
              if (f.properties.receipts.split(',').some((id: string) => !compute.has(id))) throw Error()
            show(
              `Receipt links checked · ${compute.size}/48 model checks · Reports ${reports.size} · Confirmed changes ${confirmed.size} · Points ${data.points.features.length}`,
            )
          } catch {
            show('Could not reconcile this snapshot. Check the version and the receipt links.')
          }
        }}
      />
      <p role="status">{summary}</p>
    </section>
  )
}

function Replay() {
  const [on, toggle] = useState(false)
  const [budget, setBudget] = useState<'next20' | 'next50'>('next50')
  const { example, results } = replay
  const policies = [
    ['Density', results.density],
    ['Follow-up', results.assisted],
    ['Uncertainty', results.u],
    ['Random', results.random],
  ] as const
  const best = Math.max(...policies.map(([, r]) => r[budget]))
  return (
    <section className="priorities replay">
      <h2>Which cells should we review first?</h2>
      <p>
        Average missed reference buildings found in the next{' '}
        <select
          aria-label="Inspection budget"
          value={budget}
          onChange={(e) => setBudget(e.target.value === 'next20' ? 'next20' : 'next50')}
        >
          <option value="next20">20 inspections</option>
          <option value="next50">50 inspections</option>
        </select>
      </p>
      {policies.map(([name, r]) => (
        <div className="yieldRow" key={name}>
          <span>{name}</span>
          <i style={{ width: (100 * r[budget]) / best + '%' }} />
          <strong>{r[budget].toFixed(1)}</strong>
        </div>
      ))}
      <p>
        Simulation using {replay.cells} cells from four 2020–21 blocks. Each method starts with the same{' '}
        {replay.seeds} possible corrections, one per run, with {replay.repeats} draws each. Density led
        at both budgets. Volunteer speed and historical changes remain unmeasured.
      </p>
      <h3>Try a correction</h3>
      <p>
        Example from test block {example.block}. The reference contains a missed building in{' '}
        {label(example.trigger)}. See how using it changes the next three priorities without affecting
        live assignments.
      </p>
      <button className="button" aria-pressed={on} onClick={() => toggle(!on)}>
        {on ? 'Undo example' : 'Apply example correction'}
      </button>
      <div className="picks" aria-live="polite">
        {example.rows
          .toSorted((a, b) => (on ? a.rank - b.rank : a.baseRank - b.baseRank))
          .slice(0, 3)
          .map((r) => (
            <article key={r.tile}>
              <strong>{label(r.tile)}</strong>
              <span>{on ? '#' + r.baseRank + ' → #' + r.rank : 'Rank ' + r.baseRank}</span>
              <span>{on ? r.similarity + '% similar' : r.density + '% roof cover'}</span>
            </article>
          ))}
      </div>
    </section>
  )
}
