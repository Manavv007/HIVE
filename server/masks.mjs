import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
export default JSON.parse(gunzipSync(readFileSync(new URL('./masks.json.gz', import.meta.url))))
