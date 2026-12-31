import { useEffect, useState, useRef } from 'react'
import { post } from './session'

type Pack = {
  title: string
  survey: string
  credit: string
  source: string
  asset: { bytes: number; sha256: string }
}
type Release = { pack: Pack; release: string }
type Claim = { tile: number; token: string; expires: number }
export function Field({
  working,
  finder,
}: {
  working: (value: boolean) => void
  finder: React.ReactNode
}) {
  const [data, set] = useState<Release>()
  const [open, count] = useState<number>()
  const [task, display] = useState<Claim>()
  const [image, show] = useState('')
  const [message, say] = useState('Loading mission…')
  const [busy, lock] = useState(false)
  const [left, tick] = useState(60)
  const active = useRef<Claim | undefined>(undefined)
  const refresh = async (release: string) => {
    const r = await fetch('/api/state', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw Error('Publisher unavailable')
    const state = await r.json()
    if (state.release !== release) throw Error('Mission changed. Reload this page.')
    count(state.open.review)
    return state.open.review as number
  }
  async function checkAvailability(release: string) {
    lock(true)
    say('Checking availability…')
    try {
      const available = await refresh(release)
      say(
        available
          ? 'Cells are available. You can start image review.'
          : 'Checked at ' +
              new Date().toLocaleTimeString() +
              '. No cells are open right now. You can still practice without submitting.',
      )
    } catch (e) {
      count(undefined)
      say(
        e instanceof Error && e.message.startsWith('Mission changed')
          ? e.message
          : 'Could not check availability. Please try again.',
      )
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    fetch('/pack.json', { cache: 'no-store' })
      .then((r) => r.json())
      .then(async (d: Release) => {
        const expected = new URLSearchParams(location.search).get('release')
        if (expected !== null && expected !== d.release)
          throw Error('Mission changed. Return to the host for a fresh check.')
        await refresh(d.release)
        set(d)
        say('')
        document.title = 'HIVE · ' + d.pack.title
      })
      .catch((e) => say(e.message))
  }, [])
  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image)
    },
    [image],
  )
  function stop() {
    const t = active.current
    if (!t || !data) return
    active.current = undefined
    display(undefined)
    lock(false)
    say('Review stopped. No further tasks will start.')
    void fetch('/api/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ release: data.release, action: 'stop', token: t.token }),
    })
      .then(() => refresh(data.release))
      .catch(() => count(undefined))
  }
  useEffect(() => {
    working(Boolean(task))
    if (!task) return
    window.addEventListener('pagehide', stop)
    const hidden = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hidden)
    const timer = setInterval(() => {
      const remaining = Math.ceil((task.expires - Date.now()) / 1000)
      if (remaining <= 0) stop()
      else tick(remaining)
    }, 250)
    return () => {
      window.removeEventListener('pagehide', stop)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [task, working])
  if (!data)
    return (
      <>
        <p role="status">{message}</p>
        <a className="practiceLink" href="/?practice=field">
          Practice without submitting
        </a>
      </>
    )
  const { pack, release } = data
  async function begin() {
    lock(true)
    say('Checking photo integrity…')
    try {
      if (!image) {
        const response = await fetch('/release/atlas.webp', {
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        })
        const raw = await response.arrayBuffer()
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), (v) =>
          v.toString(16).padStart(2, '0'),
        ).join('')
        if (!response.ok || raw.byteLength !== pack.asset.bytes || hash !== pack.asset.sha256)
          throw Error('Photo verification failed.')
        show(URL.createObjectURL(new Blob([raw], { type: 'image/webp' })))
      }
      if (document.hidden) throw Error('Reopen the page to start.')
      const t = await post(
        'review',
        { action: 'start', release, seconds: 60, mb: 5 },
        undefined,
        AbortSignal.timeout(8000),
      )
      active.current = t
      if (document.hidden) {
        stop()
        return
      }
      display(t)
      tick(60)
      say('')
    } catch (e) {
      say((e as Error).message)
      void refresh(release).catch(() => count(undefined))
    } finally {
      lock(false)
    }
  }
  async function vote(choice: string) {
    if (!task) return
    lock(true)
    try {
      const receipt = await post(
        'review',
        { action: 'vote', token: task.token, vote: choice, release },
        undefined,
        AbortSignal.timeout(8000),
      )
      if (receipt?.tile !== task.tile || receipt.vote !== choice) throw Error('Receipt mismatch')
      active.current = undefined
      display(undefined)
      const answer =
        choice === 'visible' ? 'Roof visible' : choice === 'none' ? 'No roof visible' : 'Unsure'
      say(
        'Observation saved · Photo ' +
          (task.tile + 1) +
          ' · ' +
          answer +
          '. Your answer helps mappers judge image clarity. It appears in the unverified export and does not confirm a building change.',
      )
      void refresh(release).catch(() => count(undefined))
    } catch {
      say('Could not confirm the save. Retry the same choice or check the export.')
    } finally {
      lock(false)
    }
  }
  return (
    <section className="box intro field">
      <small className="eyebrow">PREPAREDNESS · IMAGE REVIEW</small>
      <h1>{pack.title}</h1>
      <p>
        Can you see a building roof in this photo from {pack.survey}? Help mappers identify where the
        image is clear enough for a closer look. Choose Unsure for shadows or ambiguous shapes.
      </p>
      {task ? (
        <>
          <strong>
            Cell {task.tile + 1} of 12 · {left}s left
          </strong>
          <div
            role="img"
            aria-label={'Aerial photo of ' + pack.title + ', cell ' + (task.tile + 1)}
            style={{
              backgroundImage: 'url(' + image + ')',
              backgroundPosition:
                ((task.tile % 4) * 100) / 3 + '% ' + Math.floor(task.tile / 4) * 50 + '%',
            }}
          />
          <div className="choices">
            {[
              ['visible', 'Roof visible'],
              ['none', 'No roof visible'],
              ['unclear', 'Unsure'],
            ].map(([key, title]) => (
              <button className="button" key={key} disabled={busy} onClick={() => vote(key)}>
                {title}
              </button>
            ))}
            <button className="text" disabled={busy} onClick={stop}>
              Stop review
            </button>
          </div>
        </>
      ) : (
        <>
          <a className="practiceLink" href="/?practice=field">
            Practice without submitting
          </a>
          <p>{open ?? 'Unknown number of'} cells available · One image · 60 seconds · 5 MB budget</p>
          {open === 0 ? (
            <>
              <p>All photos are taken or reviewed. Practice here or check another project.</p>
              {finder}
            </>
          ) : (
            <p>
              Starting loads a {Math.ceil(pack.asset.bytes / 1000)} KB photo sheet. Your choice and cell
              will appear without a name in the unverified export. Hiding this tab stops the review.
            </p>
          )}
          {open ? (
            <button className="button" disabled={busy} onClick={begin}>
              Start image review
            </button>
          ) : (
            <button className="button" disabled={busy} onClick={() => checkAvailability(release)}>
              {busy ? 'Checking…' : 'Refresh availability'}
            </button>
          )}
        </>
      )}
      <p role="status">{message}</p>
      <a href="/api/observations" download="roof-observations.geojson">
        Download unverified observations
      </a>
      <p>
        <small>
          <a href={pack.source} rel="noreferrer">
            {pack.credit}
          </a>{' '}
          ·{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer">
            CC BY 4.0
          </a>
        </small>
      </p>
    </section>
  )
}
