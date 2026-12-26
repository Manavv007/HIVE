import { role, callers, links } from './config.js'
export function registerActions(registry) {
  const read = role === 'host' ? 'estimate_budget' : role === 'evidence' ? 'read_evidence' : 'read_queue'
  registry.register({
    name: read,
    effect: 'read',
    availability: location.pathname.includes('/bridge/') ? 'bridge' : 'local-only',
    callerOrigins: callers,
    description:
      role === 'host'
        ? 'Return the per-mode data limits and publisher link. Pass a visitor-specified data limit in decimal MB if supplied.'
        : role === 'field'
          ? 'Read available one-minute image reviews and completed observations.'
          : role === 'mission'
            ? 'Read live mission counts including open tasks, active checks, successful handoffs and the evidence link.'
            : 'Read attribution, methodology and evaluation limits.',
    inputSchema: {
      type: 'object',
      properties: role === 'host' ? { mb: { type: 'number', minimum: 0, maximum: 100000 } } : {},
      additionalProperties: false,
    },
    async execute(args) {
      if (role === 'host' && links.selected === 'field')
        return {
          publisher: links.mission,
          ...(args.mb >= 5 ? { oneMinuteReviewUrl: links.reviewUrl } : {}),
          durations: [60],
          reviewMB: 5,
          gpuRequired: false,
          modes: { review: 'Check whether roof shapes are visible in one photo.' },
          fits: args.mb == null ? ['ask for budget'] : args.mb >= 5 ? ['review'] : [],
        }
      if (role === 'host')
        return {
          publisher: links.mission,
          ...(args.mb >= 5 ? { oneMinuteReviewUrl: links.reviewUrl } : {}),
          reviewMB: 5,
          computeMB: 50,
          durations: [30, 60, 180],
          gpuRequired: false,
          modes: {
            review: 'Compare two aerial photos by eye and report whether a roof changed.',
            compute: 'Run an automated roof check on the local CPU.',
          },
          limit: 'Budget selects a session mode. The number of tasks a visitor can finish is unknown.',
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
          model: 'HIVE roof-v2 compact U-Net and change-v1 logistic change detector',
          benchmark: {
            target: 'roof pixels',
            survey: '2020–21 Christchurch',
            source: 'LINZ NZ Building Outlines, Crown copyright, CC BY 4.0',
            blocks: 2,
            precision: 0.8,
            recall: 0.75223,
            iou: 0.63316,
          },
          limit:
            'Numerical agreement alone cannot establish roof accuracy. Historical change accuracy remains unmeasured. Research only.',
        }
      const response = await fetch('/api/state')
      if (!response.ok) throw Error('Queue unavailable')
      const data = await response.json()
      if (!Number.isFinite(data.issued) || Math.abs(Date.now() - data.issued) > 30000)
        throw Error('Stale queue')
      if (role === 'field') {
        return {
          open: data.open,
          reviewMB: 5,
          completed: data.completed,
          requiresExplicitStart: true,
          availableWork: data.open.review + ' image reviews available. No compute tasks.',
        }
      }
      const { open, active, contributions, ranking } = data
      const coordination = {
        inProgress: active.filter((a) => a.mode === 'compute').length,
        recorded: contributions.workers.reduce((n, w) => n + w.completed, 0),
        recovered: contributions.recovered,
        contributingSessions: contributions.workers.filter((w) => w.completed > 0).length,
      }
      return {
        statusLine: `${open.review} cell${open.review === 1 ? '' : 's'} open for review, ${coordination.recorded} compute check${coordination.recorded === 1 ? '' : 's'} recorded, ${coordination.recovered} check${coordination.recovered === 1 ? '' : 's'} recovered.`,
        reviewPolicy: ranking.policy,
        nextReviewIsAudit: ranking.auditNext,
        availableWork: `${open.review} review tasks and ${open.compute} compute tasks are available now.`,
        open,
        coordination,
        reviewMB: 5,
        computeMB: 50,
        requiresExplicitStart: true,
        evidence: links.evidence,
      }
    },
  })
}
