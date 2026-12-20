export type Mode = 'review' | 'compute'
type Mask = { mask: string; embedding: number[]; uncertainty: number }
type ModelResult = { version: 'roof-v1'; scores: number[]; before: Mask; after: Mask }
export type Vote = 'same' | 'change' | 'unsure' | 'skip'
export type Task = { id: string; tile: number; expires: number }
export type Tile = {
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
  seeds: number[]
  open: Record<Mode, number>
  quarantined: number
  related: number[]
  reviewOrder: number[]
}
export async function post(path: string, body: object, key?: string, signal?: AbortSignal) {
  const r = await fetch('/api/' + path, {
    method: 'POST',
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
  count: number
  message: string
  receipt?: string
  finished?: boolean
  busy?: boolean
}

export class Session {
  worker?: Worker
  token?: string
  abort = new AbortController()
  state: Progress
  update: (v: Progress) => void
  timeout?: number
  next?: number
  constructor(mode: Mode, seconds: number, update: (v: Progress) => void) {
    this.state = { mode, ends: Date.now() + seconds * 1000, count: 0, message: 'Opening session…' }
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
  stop(message = 'Session stopped') {
    if (this.abort.signal.aborted) return
    this.abort.abort()
    this.worker?.terminate()
    clearTimeout(this.timeout)
    clearTimeout(this.next)
    if (this.token) void post('stop', {}, this.token).catch(() => {})
    this.send({ finished: true, task: undefined, message })
  }
  private async start(seconds: number) {
    try {
      const mode = this.state.mode
      const s = await post(
        'session',
        { mode, seconds, mb: mode === 'review' ? 5 : 50 },
        undefined,
        this.abort.signal,
      )
      this.token = s.id
      if (!this.live()) return
      if (mode === 'review') return this.take()
      this.send({ message: 'Loading ONNX on this device…' })
      this.worker = new Worker(new URL('./inference.ts', import.meta.url), { type: 'module' })
      this.worker.onerror = () => this.stop('Browser compute unavailable. Try review mode.')
      this.worker.onmessage = ({ data }) => {
        if (!this.live()) return
        if (data.error) return this.stop(data.error)
        if (data.ready) return this.take()
        if (this.state.task?.tile === data.tile) void this.submit(data.value)
      }
    } catch (e) {
      this.stop((e as Error).message)
    }
  }
  private async take() {
    try {
      if (!this.live()) return
      const task = await post('lease', {}, this.token, this.abort.signal)
      if (!this.live()) return
      if (task.empty) return this.stop('No open tasks right now')
      this.send({
        task,
        busy: false,
        message: this.worker ? 'Analysing tile ' + label(task.tile) : 'Compare both years',
      })
      this.worker?.postMessage(task.tile)
    } catch (e) {
      this.stop((e as Error).message)
    }
  }
  async submit(value: Vote | ModelResult) {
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
      if (ack.status === 'quarantined')
        return this.stop('Scores differed from the CPU reference. Result quarantined.')
      if (value === 'skip') return this.stop('Skipped and released')
      this.send({
        receipt: ack.id,
        count: this.state.count + 1,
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
