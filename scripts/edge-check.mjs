import build from '../.edge/build.json' with { type: 'json' }
for (const [role, url] of Object.entries(build.links)) process.env[role.toUpperCase() + '_ORIGIN'] = url
await import('./smoke.mjs')
