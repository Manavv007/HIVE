import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import pack from '../public/data/pack.json'

ort.env.wasm.numThreads = 1
ort.env.wasm.proxy = false

// Reject oversized and truncated assets before handing them to the runtime.
async function readBounded(res: Response, limit: number) {
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > limit)
    throw Error('Missing or oversized asset')
  const stream = res.body.getReader()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await stream.cancel()
      throw Error('Asset exceeded session limit')
    }
    parts.push(value)
  }
  return new Blob(parts).arrayBuffer()
}
async function verified(name: keyof typeof pack) {
  const res = await fetch('/data/' + name)
  const raw = await readBounded(res, pack[name].bytes)
  const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
  if (hex !== pack[name].sha256 || raw.byteLength !== pack[name].bytes)
    throw Error('Survey integrity check failed')
  return raw
}
async function prepare() {
  const res = await fetch(wasm)
  const binary = await readBounded(res, 24_000_000)
  ort.env.wasm.wasmBinary = binary
  const net = await ort.InferenceSession.create(new Uint8Array(await verified('change.onnx')), {
    executionProviders: ['wasm'],
  })
  const layers = await Promise.all(
    (['before.webp', 'after.webp'] as const).map(async (name) => {
      const image = await createImageBitmap(new Blob([await verified(name)]))
      const ctx = new OffscreenCanvas(1024, 768).getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(image, 0, 0)
      image.close()
      return ctx
    }),
  )
  return { net, layers }
}
const ready = prepare()
ready
  .then(() => postMessage({ ready: true }))
  .catch(() => postMessage({ error: 'Local model failed to load. Try review mode.' }))
self.onmessage = async ({ data: tile }) => {
  try {
    const { net, layers } = await ready
    const [before, after] = layers.map((ctx) => {
      const rgba = ctx.getImageData((tile % 8) * 128, Math.floor(tile / 8) * 128, 128, 128).data
      const x = new Float32Array(3 * 16384)
      for (let c = 0; c < 3; c++)
        for (let i = 0; i < 16384; i++) x[c * 16384 + i] = rgba[4 * i + c] / 255
      return new ort.Tensor('float32', x, [1, 3, 128, 128])
    })
    const { scores } = await net.run({ before, after })
    postMessage({ tile, scores: Array.from(scores.data as Float32Array, (x) => Math.round(x * 255)) })
    before.dispose()
    after.dispose()
    scores.dispose()
  } catch {
    postMessage({ error: 'Inference interrupted. No further work will run.' })
  }
}
