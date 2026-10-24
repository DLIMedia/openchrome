import { callContent } from '../background/content'
import { getTab, hostnameOf, isRestrictedUrl, normalizeUrl } from '../background/tabs'
import type { SensitiveInfo } from '../content/messages'
import { ToolError } from '../shared/errors'
import type { PermissionKind, ToolSchema } from '../shared/schemas'
import { computerPermission, type ComputerAction } from '../tools/computer'
import type { ToolContext } from '../tools/types'
import { requestDecision } from './prompts'
import { addGrant, audit, getSettings, hasGrant, inList, normalizeDomain } from './store'
import { PERMISSION_LABELS, type PermissionType } from './types'

// Every tool call passes through checkPermission (registered as a
// before-execute hook in the tool registry).

const KIND_TO_TYPE: Record<Exclude<PermissionKind, 'none' | 'plan'>, PermissionType> = {
  read: 'READ_PAGE_CONTENT',
  navigate: 'NAVIGATE',
  click: 'CLICK',
  type: 'TYPE',
  upload: 'UPLOAD',
  execute: 'EXECUTE_JAVASCRIPT',
}

// ---------------------------------------------------------------- plans

export interface Plan {
  domains: string[]
  approach: string[]
  approvedAt: number
}

const plans = new Map<string, Plan>()

export function sourceKey(ctx: ToolContext): string {
  return ctx.sessionId ? `session:${ctx.sessionId}` : `client:${ctx.clientId ?? 'default'}`
}

export function setPlan(key: string, plan: Plan): void {
  plans.set(key, plan)
}

export function getPlan(key: string): Plan | undefined {
  return plans.get(key)
}

export function clearPlan(key: string): void {
  plans.delete(key)
}

function planCovers(plan: Plan | undefined, domain: string): boolean {
  return Boolean(plan && inList(plan.domains, domain))
}

// ---------------------------------------------------------------- helpers

const clientNames = new Map<string, string>()

/** Records friendly client names (from the native host) for prompts. */
export function setClientName(clientId: string, name: string): void {
  clientNames.set(clientId, name)
}

function sourceLabel(ctx: ToolContext): string {
  if (ctx.source === 'sidepanel') return 'The OpenChrome assistant'
  const name = ctx.clientId ? clientNames.get(ctx.clientId) : undefined
  return name && !/^openchrome/i.test(name) ? name : 'Your AI agent'
}

function permissionKind(schema: ToolSchema, args: Record<string, unknown>): PermissionKind {
  if (schema.name === 'computer') return computerPermission(args.action as ComputerAction)
  if (schema.name === 'gif_creator' && args.coordinate) return 'upload'
  return schema.permission
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

function describeAction(tool: string, args: Record<string, unknown>, target: SensitiveInfo | undefined, sensitive: boolean): { summary: string; details: string[] } {
  const on = target?.label ? ` ${target.label}` : args.ref ? ` ${String(args.ref)}` : Array.isArray(args.coordinate) ? ` at (${(args.coordinate as number[]).join(', ')})` : ''
  const value = (v: unknown) => (sensitive ? '•••••• (hidden)' : `"${truncate(String(v), 120)}"`)
  switch (tool) {
    case 'navigate':
      return { summary: `Go to ${String(args.url)}`, details: [] }
    case 'tabs_create':
      return { summary: `Open a new tab at ${String(args.url)}`, details: [] }
    case 'form_input':
      return { summary: `Fill${on} with ${value(args.value)}`, details: [] }
    case 'javascript_tool':
      return { summary: 'Run JavaScript in the page', details: [truncate(String(args.text ?? ''), 600)] }
    case 'file_upload':
      return { summary: `Upload ${(args.paths as string[]).length} local file(s)${on}`, details: (args.paths as string[]).map((p) => p) }
    case 'upload_image':
      return { summary: `Upload a captured image${on}`, details: [] }
    case 'handle_dialog':
      return { summary: `${args.accept ? 'Accept' : 'Dismiss'} a JavaScript dialog`, details: [] }
    case 'computer': {
      const a = String(args.action)
      if (a === 'type') return { summary: `Type ${value(args.text)}${on ? ` into${on}` : ''}`, details: [] }
      if (a === 'key') return { summary: `Press ${String(args.text)}`, details: [] }
      return { summary: `${a.replace(/_/g, ' ')}${on}`.replace(/^./, (c) => c.toUpperCase()), details: [] }
    }
    default:
      return { summary: `Use ${tool}`, details: [] }
  }
}

async function sensitiveTarget(tabId: number, args: Record<string, unknown>, tool: string): Promise<SensitiveInfo | undefined> {
  try {
    if (tool === 'form_input' || (tool === 'computer' && typeof args.ref === 'string')) {
      return await callContent<SensitiveInfo>(tabId, { oc: 'sensitive_target', ref: String(args.ref) })
    }
    return await callContent<SensitiveInfo>(tabId, { oc: 'sensitive_target' })
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------- check

export async function checkPermission(schema: ToolSchema, args: Record<string, unknown>, ctx: ToolContext): Promise<void> {
  const kind = permissionKind(schema, args)
  if (kind === 'none' || kind === 'plan') return
  const type = KIND_TO_TYPE[kind]
  const settings = await getSettings()

  // Resolve the domain the action affects.
  let domain = ''
  let tabId: number | undefined
  let fromDomain = ''
  const url = typeof args.url === 'string' ? args.url.trim() : undefined
  if ((schema.name === 'navigate' || schema.name === 'tabs_create') && url && url !== 'back' && url !== 'forward') {
    domain = normalizeDomain(hostnameOf(normalizeUrl(url)))
    if (schema.name === 'navigate') {
      const tab = await getTab(args.tabId as number | undefined).catch(() => undefined)
      fromDomain = normalizeDomain(hostnameOf(tab?.url))
    }
  } else if (schema.name === 'tabs_create') {
    return // a blank tab
  } else {
    const tab = await getTab(args.tabId as number | undefined)
    tabId = tab.id
    if (isRestrictedUrl(tab.url)) return // the tool itself refuses restricted pages
    domain = normalizeDomain(hostnameOf(tab.url))
  }
  if (!domain) return

  const source = sourceKey(ctx)
  const base = { tool: schema.name, domain, type, source: ctx.source === 'mcp' ? `mcp:${ctx.clientId ?? '?'}` : `sidepanel:${ctx.sessionId ?? '?'}` }

  if (inList(settings.blockedDomains, domain)) {
    await audit({ ...base, at: Date.now(), decision: 'blocked', via: 'policy' })
    throw new ToolError('blocked_domain', `${domain} is blocked in OpenChrome settings. Do not try to work around this.`)
  }
  if (settings.permissionMode === 'skip_all_permission_checks') return

  // Typing into passwords, card numbers and similar always needs a fresh OK.
  let target: SensitiveInfo | undefined
  if (type === 'TYPE' && tabId !== undefined) target = await sensitiveTarget(tabId, args, schema.name)
  else if ((type === 'CLICK' || type === 'UPLOAD') && tabId !== undefined && typeof args.ref === 'string') target = await sensitiveTarget(tabId, args, 'form_input')
  const sensitive = Boolean(target?.sensitive && type === 'TYPE')
  const forcePrompt = inList(settings.forcePromptDomains, domain)
  const plan = getPlan(source)

  if (!sensitive && !forcePrompt) {
    if (planCovers(plan, domain)) return
    if (settings.permissionMode === 'ask' && (await hasGrant(domain, type))) return
  }
  if (settings.permissionMode === 'follow_a_plan' && !planCovers(plan, domain)) {
    await audit({ ...base, at: Date.now(), decision: 'denied', via: 'plan', note: 'no approved plan covers this domain' })
    throw new ToolError(
      'permission_denied',
      `${domain} is not part of an approved plan. Call update_plan with the domains you need and your approach, and wait for the user to approve it.`,
    )
  }

  const { summary, details } = describeAction(schema.name, args, target, sensitive)
  const reason = sensitive
    ? `This looks like a sensitive field (${target?.kind}). OpenChrome asks every time.`
    : forcePrompt
      ? `${domain} is set to always ask.`
      : fromDomain && fromDomain !== domain
        ? `This leaves ${fromDomain}.`
        : undefined
  ctx.notifyWaiting?.((settings.promptTimeoutSec + 15) * 1000)
  const decision = await requestDecision(
    {
      domain,
      type: fromDomain && fromDomain !== domain ? 'DOMAIN_TRANSITION' : type,
      tool: schema.name,
      summary: `${sourceLabel(ctx)} wants to ${PERMISSION_LABELS[type]} ${domain}: ${summary}`,
      details,
      onceOnly: sensitive || forcePrompt,
      reason,
      source: base.source,
    },
    settings.promptTimeoutSec,
  )

  if (decision === 'deny' || decision === 'timeout') {
    await audit({ ...base, at: Date.now(), decision: 'denied', via: decision === 'timeout' ? 'timeout' : 'prompt' })
    throw new ToolError(
      'permission_denied',
      decision === 'timeout' ? `The user did not answer the permission request for ${domain} in time.` : `The user declined: ${summary}. Do not retry this action.`,
    )
  }
  if (decision === 'allow_always' && !sensitive && !forcePrompt) await addGrant(domain, type, base.source)
  if (decision === 'allow_all_always' && !sensitive && !forcePrompt) await addGrant(domain, '*', base.source)
  await audit({ ...base, at: Date.now(), decision: 'allowed', via: 'prompt', note: decision })

  // The page may have navigated while the prompt was open.
  if (tabId !== undefined) {
    const now = await getTab(tabId).catch(() => undefined)
    const nowDomain = normalizeDomain(hostnameOf(now?.url))
    if (nowDomain !== domain) {
      throw new ToolError('domain_changed', `The tab moved from ${domain} to ${nowDomain || 'another page'} while waiting for permission, so the action was cancelled.`)
    }
  }
}
