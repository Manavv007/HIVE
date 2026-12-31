import { ArrowRight, ClipboardList, Download } from 'lucide-react'
import { label, room, type Progress, type Tile } from './session'
import './contribution.css'

export const reports = {
  change: 'Possible change',
  same: 'Looks the same',
  unsure: 'Unsure',
  skip: 'Skipped',
}
export function outcome(t: Tile) {
  if (!t.reviewId) return 'No review yet'
  if (room) return 'Room only'
  if (t.verdict === 'rejected') return 'Report rejected'
  if (t.verdict !== 'confirmed') return 'Awaiting a curator'
  return t.finding === 'change' ? 'Change confirmed' : 'Confirmed unchanged'
}
export function EvidencePath({ tile: t, online }: { tile: Tile; online: boolean }) {
  const exported = !room && t.verdict === 'confirmed' && t.finding === 'change'
  return (
    <section className="evidencePath" aria-label="How this area was assessed">
      <h3>How this area was assessed</h3>
      {!online && <small>Last known status · connection lost</small>}
      <dl>
        <div>
          <dt>Model</dt>
          <dd>{t.computeId ? 'Both surveys analyzed' : 'No model check yet'}</dd>
        </div>
        <div>
          <dt>Volunteer</dt>
          <dd>{t.vote ? reports[t.vote] : 'No review yet'}</dd>
        </div>
        <div>
          <dt>Curator</dt>
          <dd>
            {room ? 'Unavailable in rehearsal' : !t.reviewId ? 'Needs a volunteer report' : outcome(t)}
          </dd>
        </div>
      </dl>
      <p>
        {room
          ? 'This rehearsal stays in the room. It cannot change public results.'
          : exported
            ? 'This 60 × 60 m area is included in the confirmed export. Its boundary covers the whole review area.'
            : t.verdict === 'rejected'
              ? 'The curator rejected this report. The area is excluded from the export.'
              : t.verdict === 'confirmed'
                ? 'The curator found no change. Only areas with a confirmed change enter the export.'
                : 'A curator must confirm a change before this area can enter the export.'}
      </p>
      {exported && online && (
        <a className="text" href="/api/export" download="hive-review-areas.geojson">
          <Download size={16} />
          Download all confirmed areas
        </a>
      )}
    </section>
  )
}

export function Contribution({
  progress: p,
  tiles,
  inspect,
  online,
}: {
  progress: Progress
  tiles: Tile[]
  inspect: (tile: number) => void
  online: boolean
}) {
  const compute = p.mode === 'compute'
  const items = p.accepted.map((a) => {
    const tile = tiles[a.tile]
    const synced = online && (compute ? tile?.computeId : tile?.reviewId) === a.id
    return {
      ...a,
      synced,
      status: synced ? outcome(tile) : online ? 'Updating board…' : 'Board offline',
    }
  })
  const last = items.at(-1)
  const n = items.length
  const summary = !n
    ? 'No confirmed results yet'
    : compute
      ? 'Your browser analyzed ' + n + (n === 1 ? ' area' : ' areas')
      : 'You reviewed ' + n + (n === 1 ? ' area' : ' areas')
  return (
    <>
      <small className="eyebrow">
        <ClipboardList size={18} />
        {room ? 'Rehearsal results' : 'Your session'}
      </small>
      <h2 className="resultTitle">{summary}</h2>
      <p role="status">{p.message}</p>
      {last ? (
        <section className="sessionResult" aria-label="Your saved work">
          <p>
            {compute
              ? 'Your browser compared roof shapes across both surveys. The results help prioritize areas for people to inspect.'
              : 'Each answer is a volunteer observation. Only a curator can confirm a change.'}
          </p>
          {room && <p>These results expire with the room and stay out of public exports.</p>}
          <button className="inspectResult" disabled={!last.synced} onClick={() => inspect(last.tile)}>
            <span>
              Inspect {label(last.tile)}
              <small>
                {last.vote ? reports[last.vote] + ' · ' : ''}
                {last.status}
              </small>
            </span>
            <ArrowRight size={18} />
          </button>
          <details>
            <summary>Session receipts ({n})</summary>
            <ol>
              {items.map((item) => (
                <li key={item.id}>
                  <button disabled={!item.synced} onClick={() => inspect(item.tile)}>
                    <b>{label(item.tile)}</b> · {item.vote ? reports[item.vote] + ' · ' : ''}
                    {item.status}
                  </button>
                  <code>{item.id}</code>
                </li>
              ))}
            </ol>
          </details>
        </section>
      ) : (
        <p>Only results acknowledged by the server count toward your total.</p>
      )}
      {p.busy && <p>An upload may have arrived without a receipt. Check the board before retrying.</p>}
    </>
  )
}
