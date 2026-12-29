import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import pack from '../public/data/pack.json'

ort.env.wasm.numThreads = 1
ort.env.wasm.proxy = false

const runtime = {
  bytes: 14848852,
  sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
}
const started = performance.now()
// Reject oversized and truncated assets before handing them to the runtime.
async function readBounded(res: Response, limit: number, download = false) {
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > limit)
    throw Error('Missing or oversized asset')
  const stream = res.body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0,
    last = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await stream.cancel()
      throw Error('Asset exceeded session limit')
    }
    if (download && (size - last >= 250000 || size === limit)) {
      last = size
      postMessage({
        stage:
          'Downloading CPU runtime · ' +
          (size / 1e6).toFixed(2) +
          ' / ' +
          (limit / 1e6).toFixed(2) +
          ' MB',
      })
    }
    parts.push(value)
  }
  return new Blob(parts).arrayBuffer()
}
async function verified(name: keyof typeof pack | 'wasm', cached?: Response) {
  const spec = name === 'wasm' ? runtime : pack[name]
  const download = name === 'wasm' && !cached
  if (download) postMessage({ stage: 'Waiting for the CPU runtime download…' })
  const res = cached ?? (await fetch(name === 'wasm' ? wasm : '/data/' + name))
  const raw = await readBounded(res, spec.bytes, download)
  if (name === 'wasm') postMessage({ stage: 'Verifying CPU runtime…' })
  const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  if (hex !== spec.sha256 || raw.byteLength !== spec.bytes) throw Error('Survey integrity check failed')
  return raw
}
async function loadRuntime() {
  // One public binary, no images, identities, receipts or model outputs.
  let cache: Cache | undefined
  const key = new URL('/hive-cache/cpu-runtime', self.location.href).href
  try {
    cache = await caches.open('hive-cpu')
    const hit = await cache.match(key)
    if (hit) {
      try {
        return { binary: await verified('wasm', hit), reused: true }
      } catch {
        await cache.delete(key)
      }
    }
  } catch {
    cache = undefined
  }
  const binary = await verified('wasm')
  if (cache) await cache.put(key, new Response(binary.slice(0))).catch(() => {})
  return { binary, reused: false }
}
async function prepare() {
  postMessage({ stage: 'Checking saved CPU runtime…' })
  const { binary, reused } = await loadRuntime()
  ort.env.wasm.wasmBinary = binary
  postMessage({ stage: 'Loading change model…' })
  const net = await ort.InferenceSession.create(new Uint8Array(await verified('change.onnx')), {
    executionProviders: ['wasm'],
  })
  postMessage({ stage: 'Loading roof model…' })
  const roof = await ort.InferenceSession.create(new Uint8Array(await verified('roof.onnx')), {
    executionProviders: ['wasm'],
  })
  postMessage({ stage: 'Preparing aerial images…' })
  const layers = await Promise.all(
    (['before.webp', 'after.webp'] as const).map(async (name) => {
      const image = await createImageBitmap(new Blob([await verified(name)]))
      const ctx = new OffscreenCanvas(1024, 768).getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(image, 0, 0)
      image.close()
      return ctx.getImageData(0, 0, 1024, 768).data
    }),
  )
  // Warm the CPU backend without inspecting a volunteer task or holding a lease.
  postMessage({ stage: 'Checking CPU speed…' })
  const t = performance.now()
  await segment(
    roof,
    new ort.Tensor('float32', new Float32Array(3 * 160 * 160).fill(0.42), [1, 3, 160, 160]),
  )
  const probeMs = Math.ceil(performance.now() - t)
  const sources = new Set(
    [wasm, ...Object.keys(pack).map((n) => '/data/' + n)].map(
      (x) => new URL(x, self.location.href).href,
    ),
  )
  if (reused) sources.delete(new URL(wasm, self.location.href).href)
  const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(
    (x) => sources.has(x.name),
  )
  const bytes =
    resources.length === sources.size ? resources.reduce((s, r) => s + r.transferSize, 0) : null
  return {
    net,
    layers,
    roof,
    stats: { probeMs, bytes, reused, setupMs: Math.round(performance.now() - started) },
  }
}
const ready = prepare()
ready
  .then(({ stats }) => postMessage({ ready: true, stats }))
  .catch(() => postMessage({ error: 'Local model failed to load. Try review mode.' }))
function crop(rgba: Uint8ClampedArray, tile: number, halo: number) {
  const size = 128 + halo * 2
  const data = new Float32Array(3 * size * size)
  for (let r = 0; r < size; r++) {
    const y = Math.min(767, Math.max(0, Math.floor(tile / 8) * 128 + r - halo))
    for (let col = 0; col < size; col++) {
      const x = Math.min(1023, Math.max(0, (tile % 8) * 128 + col - halo))
      for (let c = 0; c < 3; c++)
        data[c * size * size + r * size + col] = rgba[(y * 1024 + x) * 4 + c] / 255
    }
  }
  return new ort.Tensor('float32', data, [1, 3, size, size])
}

async function segment(roof: ort.InferenceSession, rgb: ort.Tensor) {
  const { probability, embedding } = await roof.run({ rgb })
  const p = probability.data as Float32Array,
    f = embedding.data as Float32Array
  if (p.length !== 16384 || f.length !== 24 || !p.every(Number.isFinite) || !f.every(Number.isFinite))
    throw Error('Invalid output')
  const mask = new Uint8Array(2048)
  let sum = 0
  for (let i = 0; i < p.length; i++) {
    if (p[i] >= 0.5) mask[i >> 3] |= 1 << (i % 8)
    sum += 4 * p[i] * (1 - p[i])
  }
  const norm = Math.max(1e-8, Math.hypot(...f))
  const result = {
    mask: btoa(String.fromCharCode(...mask)),
    uncertainty: Math.round((sum * 255) / p.length),
    embedding: Array.from(f, (x) => Math.round((255 * x) / norm)),
  }
  rgb.dispose()
  probability.dispose()
  embedding.dispose()
  return result
}
self.onmessage = async ({ data: tile }) => {
  try {
    const { net, layers, roof } = await ready
    const [before, after] = layers.map((layer) => crop(layer, tile, 0))
    const { scores } = await net.run({ before, after })
    const value = {
      version: 'roof-v2',
      scores: Array.from(scores.data as Float32Array, (x) => Math.round(x * 255)),
      before: await segment(roof, crop(layers[0], tile, 16)),
      after: await segment(roof, crop(layers[1], tile, 16)),
    }
    postMessage({ tile, value })
    before.dispose()
    after.dispose()
    scores.dispose()
  } catch {
    postMessage({ error: 'Inference interrupted. No further work will run.' })
  }
}
