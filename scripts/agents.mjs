import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  existsSync,
  copyFileSync,
  cpSync,
} from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { unzipSync } from 'fflate'
import { roles, graph } from '../agents/networks.mjs'
const pin = '588a6b150af31d513a3a8df1be2349d51eabeb58'
const hash = '5b474eae43ff250d67ce59cf19d3f42bae70575ab5e487ca29a9b8fa8d33fdc9'
const cache = '.cache/cognizant',
  base = cache + '/skills/agentify-website',
  zip = '.cache/runtime.zip'
const mkdir = (p) => mkdirSync(p, { recursive: true })
mkdir(cache)
if (!existsSync(zip))
  execFileSync('curl', [
    '-fsSL',
    '--retry',
    '2',
    '--max-time',
    '120',
    'https://codeload.github.com/cognizant-ai-labs/agentic-web/zip/' + pin,
    '-o',
    zip,
  ])
const bytes = read(zip)
if (createHash('sha256').update(bytes).digest('hex') !== hash)
  throw Error('Upstream archive changed. Inspect it before refreshing the pin.')
for (const [path, body] of Object.entries(unzipSync(bytes))) {
  const rel = path.slice(path.indexOf('/') + 1)
  if (
    !/^(skills\/agentify-website\/|conformance\/|LICENSE$)/.test(rel) ||
    rel.includes('..') ||
    rel.endsWith('/')
  )
    continue
  const dest = cache + '/' + rel
  mkdir(dest.slice(0, dest.lastIndexOf('/')))
  write(dest, body)
}
const { parseHocon } = await import('../' + base + '/runtime/hocon.js')
const rules = parseHocon(read(base + '/templates/network.hocon', 'utf8')).commondefs.replacement_strings
const port = Number(process.env.PORT || 4173)
const links = {
  mission: process.env.MISSION_ORIGIN || 'http://localhost:' + port,
  host: process.env.HOST_ORIGIN || 'http://localhost:' + (port + 1),
  evidence: process.env.EVIDENCE_ORIGIN || 'http://localhost:' + (port + 2),
}
for (const link of Object.values(links))
  if (new URL(link).origin !== link || !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1):)/.test(link))
    throw Error('Use exact HTTPS origins or loopback for development')
if (new Set(Object.values(links)).size !== 3) throw Error('Each site needs its own origin')
const defaultByok = 'https://api.otari.ai/api/v1'
const router = process.env.HIVE_ROUTER || defaultByok
const local = /^http:\/\/(localhost|127\.0\.0\.1):/.test(router)
const localInference = local && process.env.HIVE_LOCAL_MODEL === '1'
if (local && !localInference)
  throw Error(
    'Loopback inference requires HIVE_LOCAL_MODEL=1. No visitor keys are sent to this endpoint.',
  )
if (process.env.HIVE_LOCAL_MODEL === '1' && !local)
  throw Error('Local inference requires a loopback HIVE_ROUTER URL.')
const model = process.env.HIVE_MODEL || 'alibaba/qwen3.8-flash'
if (
  new URL(router).username ||
  new URL(router).password ||
  new URL(router).search ||
  new URL(router).hash
)
  throw Error('Never include credentials or query parameters in the public router URL')
if (!/^https:\/\//.test(router) && !/^http:\/\/(localhost|127\.0\.0\.1):/.test(router))
  throw Error('Unsafe inference URL')
cpSync(base + '/runtime', 'dist/runtime', { recursive: true })
copyFileSync(cache + '/LICENSE', 'dist/runtime/UPSTREAM-LICENSE')
copyFileSync(base + '/templates/assistant.css', 'dist/assistant.css')
for (const [role, r] of Object.entries(roles)) {
  const dir = 'dist/sites/' + role
  mkdir(dir + '/bridge')
  const partner = { host: 'mission', mission: 'evidence' }[role]
  const peer = partner ? links[partner] + '/' + roles[partner].name : null
  const callers = role === 'host' ? [] : [role === 'mission' ? links.host : links.mission]
  const network = graph(role, peer, rules, model)
  const json = (file, body) => write(dir + '/' + file, JSON.stringify(body, null, 2) + '\n')
  json(r.name + '.hocon', network)
  json('agent-manifest.json', {
    brand: 'HIVE · ' + role,
    networks: [
      { name: r.name, front_man: r.name, hocon: './' + r.name + '.network.json', ...network.metadata },
    ],
    llm_router: {
      base_url: router,
      byok_router: local ? defaultByok : router,
      mock: false,
      publisher_funded: localInference,
    },
    allowed_peers: partner ? [links[partner]] : [],
    peer_policy: { mode: 'closed', deny_origins: [] },
    agent_mcp: {
      protocol: 'nsdeploy-agent-mcp/v1',
      network: r.name,
      front_man: r.name,
      available: false,
      reason: 'Browser actions only.',
    },
    linking: {
      protocol: 'nsdeploy-link/v1',
      exports: [{ network: r.name, front_man: r.name, aliases: [r.name], url: r.name }],
      imports: [],
    },
    deployment: { mode: 'static', self_contained_runtime: true, browser_mock: false, direct_byok: true },
    actions: {
      version: 1,
      module: './actions.js',
      bridge: './bridge/action-bridge.html',
      agentTools: [r.read],
    },
  })
  json('links.json', { version: 1, networks: { [r.name]: {} } })
  write(
    dir + '/config.js',
    'export const {role,links,callers,localInference} = ' +
      JSON.stringify({ role, links, callers, localInference }),
  )
  copyFileSync('agents/actions.js', dir + '/actions.js')
  if (callers.length)
    write(dir + '/bridge/bridge-actions.js', "export {registerActions} from '../actions.js'\n")
  execFileSync(
    process.execPath,
    [
      base + '/scripts/build_network.mjs',
      dir + '/' + r.name + '.hocon',
      '--manifest',
      dir + '/agent-manifest.json',
      '--runtime',
      'dist/runtime',
    ],
    { stdio: 'inherit' },
  )
}
