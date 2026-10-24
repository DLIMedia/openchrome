import { getSettings } from '../permissions/store'
import { requestDecision } from '../permissions/prompts'
import { setPlan, sourceKey } from '../permissions/manager'
import { audit, normalizeDomain } from '../permissions/store'
import { ToolError } from '../shared/errors'
import { text } from '../shared/protocol'
import { defineTool } from './types'

export const updatePlan = defineTool<{ domains: string[]; approach: string[] }>({
  name: 'update_plan',
  async execute({ domains, approach }, ctx) {
    const clean = [...new Set(domains.map((d) => normalizeDomain(d.replace(/^https?:\/\//, '').split('/')[0])).filter(Boolean))]
    if (clean.length === 0) throw new ToolError('invalid_args', 'domains must list at least one site, e.g. "example.com".')
    const settings = await getSettings()
    const source = ctx.source === 'mcp' ? `mcp:${ctx.clientId ?? '?'}` : `sidepanel:${ctx.sessionId ?? '?'}`
    ctx.notifyWaiting?.((settings.promptTimeoutSec + 15) * 1000)
    const decision = await requestDecision(
      {
        domain: clean.join(', '),
        type: 'PLAN_APPROVAL',
        tool: 'update_plan',
        summary: `Your AI agent proposes a plan on ${clean.length} site${clean.length === 1 ? '' : 's'}.`,
        details: [],
        onceOnly: true,
        plan: { domains: clean, approach },
        source,
      },
      settings.promptTimeoutSec,
    )
    const ok = decision === 'allow_once' || decision === 'allow_always' || decision === 'allow_all_always'
    await audit({ at: Date.now(), tool: 'update_plan', domain: clean.join(', '), type: 'PLAN_APPROVAL', decision: ok ? 'allowed' : 'denied', via: decision === 'timeout' ? 'timeout' : 'prompt', source })
    if (!ok) throw new ToolError('permission_denied', 'The user did not approve the plan. Ask them how they would like to proceed.')
    setPlan(sourceKey(ctx), { domains: clean, approach, approvedAt: Date.now() })
    return text(`Plan approved. You may act on: ${clean.join(', ')}. Sensitive fields still ask for confirmation, and other sites still need permission.`)
  },
})
