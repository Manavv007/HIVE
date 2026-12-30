export type Mode = 'review' | 'compute'
type Mask = { mask: string; embedding: number[]; uncertainty: number }
type ModelResult = { version: 'roof-v2'; scores: number[]; before: Mask; after: Mask }
export type Vote = 'same' | 'change' | 'unsure' | 'skip'
export type Task = { id: string; tile: number; expires: number }
export type Mark = { x: number; y: number; year: 'before' | 'after' }
export type Tile = {
  follow?: boolean
  priority?: {
    source?: number
    density: number
    gap: number
    similarity?: number
    score: number
    baseRank: number
    rank: number
  }
  mark?: Mark
  computeId?: string
  revision?: number
  finding?: string
  tile: number
  score?: number
  roofArea?: [number, number]
  uncertainty?: number
  vote?: Vote
  reviewId?: string
  verdict?: string
  similarity?: number
}
export type Snapshot = {
  tiles: Tile[]
  active: { tile: number; mode: Mode }[]
  contributions: {
    workers: { number: number; completed: number; tile?: number }[]
    recovered: number
    transfers: { tile: number; from: number; to: number; recovered: boolean }[]
  }
  seeds: number[]
  open: Record<Mode, number>
  quarantined: number
  ranking: { version: string; policy: string; sources: number[]; auditNext: boolean; revision: number }
  related: number[]
  reviewOrder: number[]
}
const requestedRoom =
  typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('room')
export const room =
  requestedRoom === null
    ? null
    : /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestedRoom)
      ? requestedRoom
      : 'invalid'
export const api = (path: string) => (room ? '/api/rooms/' + room + '/' : '/api/') + path
export async function post(path: string, body: object, key?: string, signal?: AbortSignal) {
  const r = await fetch(api(path), {
    method: 'POST',
    redirect: 'error',
    signal,
    keepalive: path === 'stop',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify(body),
  })
  const data = await r.json()
  if (!r.ok) throw Error(data.error || 'Request failed')
  return data
}
export const label = (tile: number) => 'ABCDEF'[Math.floor(tile / 8)] + ((tile % 8) + 1)
export type Progress = {
  mode: Mode
  task?: Task
  ends: number
  message: string
  accepted: { id: string; tile: number; vote?: Vote }[]
  finished?: boolean
  busy?: boolean
  stats?: { reused: boolean; setupMs: number; probeMs: number; bytes: number | null }
  taskEnds?: number
  offerReview?: boolean
}

export class Session {
  worker?: Worker
  token?: string
  abort = new AbortController()
  state: Progress
  update: (v: Progress) => void
  timeout?: number
  next?: number
  watchdog?: number
  constructor(mode: Mode, seconds: number, update: (v: Progress) => void) {
    this.state = { mode, accepted: [], ends: Date.now() + seconds * 1000, message: 'Opening session…' }
    this.update = update
    this.timeout = window.setTimeout(() => this.stop('Time limit reached'), seconds * 1000)
    this.send({})
    void this.start(seconds)
  }
  live() {
    if (this.abort.signal.aborted) return false
    if (document.hidden || Date.now() >= this.state.ends) {
      this.stop('Session ended')
      return false
    }
    return true
  }
  send(p: Partial<Progress>) {
    this.state = { ...this.state, ...p }
    this.update(this.state)
  }
  private guard(ms: number, message: string) {
    clearTimeout(this.watchdog)
    this.watchdog = window.setTimeout(() => this.stop(message, this.state.mode === 'compute'), ms)
  }
  stop(message = 'Session stopped', offerReview = false) {
    if (this.abort.signal.aborted) return
    this.abort.abort()
    this.worker?.terminate()
    clearTimeout(this.timeout)
    clearTimeout(this.next)
    clearTimeout(this.watchdog)
    if (this.token) void post('stop', {}, this.token).catch(() => {})
    this.send({ finished: true, task: undefined, message, offerReview })
  }
  private async start(seconds: number) {
    try {
      const mode = this.state.mode
      this.guard(10000, 'Could not open a session in time.')
      const s = await post(
        'session',
        { mode, seconds, mb: mode === 'review' ? 5 : 50 },
        undefined,
        this.abort.signal,
      )
      this.token = s.id
      if (!this.live()) return
      if (mode === 'review') return this.take()
      // Keep the original opt-in deadline. Reserve five seconds for processing.
      const setupMs = Math.min(120000, this.state.ends - Date.now() - 5000)
      let stage = 'Starting the compute worker…'
      clearTimeout(this.watchdog)
      this.watchdog = window.setTimeout(() => {
        const hint = seconds < 180 ? 'Try a longer session or image review.' : 'Try image review.'
        this.stop('Setup timed out. Last step: ' + stage + ' No cell was claimed. ' + hint, true)
      }, setupMs)
      this.send({ message: stage })
      this.worker = new Worker(new URL('./inference.ts', import.meta.url), { type: 'module' })
      this.worker.onerror = () => this.stop('Browser compute unavailable. Try review mode.', true)
      this.worker.onmessage = ({ data }) => {
        if (!this.live()) return
        if (data.error) return this.stop(data.error, true)
        if (data.stage) {
          stage = data.stage
          return this.send({ message: stage })
        }
        if (data.ready) {
          this.send({ stats: data.stats })
          if (data.stats.probeMs > 2000)
            return this.stop('CPU check took over two seconds. No cell was claimed.', true)
          return this.take()
        }
        if (this.state.task?.tile === data.tile) void this.submit(data.value)
      }
    } catch (e) {
      this.stop((e as Error).message, this.state.mode === 'compute')
    }
  }
  private standingBy = false
  wake(snapshot: Snapshot) {
    if (!this.standingBy || !this.live()) return
    if (snapshot.open.compute > 0 || !snapshot.active.some((a) => a.mode === 'compute')) {
      clearTimeout(this.next)
      void this.take()
    }
  }
  private async take() {
    try {
      if (!this.live()) return
      this.standingBy = false
      this.guard(10000, 'Task request timed out.')
      const requested = performance.now()
      const task = await post('lease', {}, this.token, this.abort.signal)
      if (!this.live()) return
      if (task.waiting && this.worker) {
        clearTimeout(this.watchdog)
        this.standingBy = true
        this.send({ message: 'Waiting for the last checks. Ready to take over a released cell.' })
        // Backstop for a disconnected event stream or an update racing the response.
        this.next = window.setTimeout(() => this.take(), 2000)
        return
      }
      if (task.empty) return this.stop('No open tasks right now')
      // Subtract the entire round trip instead of relying on synchronized clocks.
      const remaining = task.remainingMs - (performance.now() - requested)
      if (!Number.isFinite(remaining) || remaining <= 0) return this.stop('Task expired before arrival.')
      this.guard(remaining, 'Task time limit reached. Start again for a fresh cell.')
      this.send({
        taskEnds: Date.now() + remaining,
        task,
        busy: false,
        message: this.worker ? 'Analysing tile ' + label(task.tile) : 'Compare both years',
      })
      this.worker?.postMessage(task.tile)
    } catch (e) {
      this.stop((e as Error).message, this.state.mode === 'compute')
    }
  }
  async submit(value: Vote | ModelResult | { vote: 'change'; mark: Mark }) {
    const task = this.state.task
    if (!task || !this.live() || this.state.busy) return
    this.send({ busy: true, message: 'Checking result…' })
    try {
      const body = { id: task.id, tile: task.tile, value }
      const write = () => post('result', body, this.token, this.abort.signal)
      let ack
      try {
        ack = await write()
      } catch (e) {
        if (!(e instanceof TypeError) || !this.live()) throw e
        ack = await write()
      }
      if (!this.live()) return
      if (
        ack?.id !== task.id ||
        ack.tile !== task.tile ||
        !(value === 'skip' ? ack.status === 'skipped' : ['recorded', 'quarantined'].includes(ack.status))
      )
        return this.stop('Receipt unknown. Check mission activity.')
      this.send({ busy: false })
      if (ack.status === 'quarantined')
        return this.stop('Scores differed from the CPU reference. Result quarantined.')
      if (value === 'skip') return this.stop('Skipped and released')
      clearTimeout(this.watchdog)
      this.send({
        taskEnds: undefined,
        accepted: [
          ...this.state.accepted,
          {
            id: task.id,
            tile: task.tile,
            vote: typeof value === 'string' ? value : 'vote' in value ? value.vote : undefined,
          },
        ],
        task: undefined,
        message: 'Result recorded',
      })
      if (this.worker) await this.take()
      else this.next = window.setTimeout(() => this.take(), 150)
    } catch (e) {
      this.stop(
        e instanceof TypeError ? 'Receipt unknown. Check mission activity.' : (e as Error).message,
      )
    }
  }
}
