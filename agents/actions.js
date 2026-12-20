import { role, callers, links } from './config.js'
export function registerActions(registry) {
  const read = role === 'host' ? 'estimate_budget' : role === 'mission' ? 'read_queue' : 'read_evidence'
  registry.register({
    name: read,
    effect: 'read',
    availability: location.pathname.includes('/bridge/') ? 'bridge' : 'local-only',
    callerOrigins: callers,
    description:
      role === 'host'
        ? 'Return the per-mode data limits and publisher link. Pass a visitor-specified data limit in decimal MB if supplied.'
        : role === 'mission'
          ? 'Return live open task counts and evidence link.'
          : 'Read attribution, methodology and evaluation limits.',
    inputSchema: {
      type: 'object',
      properties: role === 'host' ? { mb: { type: 'number', minimum: 0, maximum: 100000 } } : {},
      additionalProperties: false,
    },
    async execute(args) {
      if (role === 'host')
        return {
          publisher: links.mission,
          reviewMB: 5,
          computeMB: 50,
          durations: [30, 60, 180],
          gpuRequired: false,
          fits:
            args.mb == null
              ? ['ask for budget']
              : args.mb >= 50
                ? ['review', 'compute']
                : args.mb >= 5
                  ? ['review']
                  : [],
        }
      if (role === 'evidence')
        return {
          source: 'LINZ Christchurch CC BY 4.0 imagery 2015–16 and 2025',
          model: '18-feature logistic change detector',
          limit:
            'Server checks scores against CPU inference, not roof truth. No accuracy estimate or live emergency use.',
        }
      const response = await fetch('/api/state')
      if (!response.ok) throw Error('Queue unavailable')
      const { open } = await response.json()
      return { open, reviewMB: 5, computeMB: 50, requiresExplicitStart: true, evidence: links.evidence }
    },
  })
}
