export type PermissionMode = 'ask' | 'follow_a_plan' | 'skip_all_permission_checks'

export type PermissionType = 'NAVIGATE' | 'READ_PAGE_CONTENT' | 'CLICK' | 'TYPE' | 'UPLOAD' | 'EXECUTE_JAVASCRIPT' | 'PLAN_APPROVAL' | 'DOMAIN_TRANSITION'

export const PERMISSION_LABELS: Record<PermissionType, string> = {
  NAVIGATE: 'visit',
  READ_PAGE_CONTENT: 'read pages on',
  CLICK: 'click on',
  TYPE: 'type on',
  UPLOAD: 'upload files to',
  EXECUTE_JAVASCRIPT: 'run JavaScript on',
  PLAN_APPROVAL: 'follow a plan on',
  DOMAIN_TRANSITION: 'leave the current site for',
}

export interface Settings {
  permissionMode: PermissionMode
  /** Domains OpenChrome never acts on. Supports "*.example.com". */
  blockedDomains: string[]
  /** Domains where every action asks and "always allow" is not offered. */
  forcePromptDomains: string[]
  /** Seconds to wait for an answer before denying. */
  promptTimeoutSec: number
}

export const DEFAULT_SETTINGS: Settings = {
  permissionMode: 'ask',
  blockedDomains: [],
  forcePromptDomains: [],
  promptTimeoutSec: 120,
}

export interface Grant {
  domain: string
  /** A permission type, or "*" for every action on the domain. */
  type: PermissionType | '*'
  createdAt: number
  source: string
}

export type Decision = 'allow_once' | 'allow_always' | 'allow_all_always' | 'deny'

export interface PromptRequest {
  id: string
  domain: string
  type: PermissionType
  tool: string
  summary: string
  details: string[]
  /** Hide "always allow" (force-prompt domains, sensitive fields, plans). */
  onceOnly: boolean
  reason?: string
  plan?: { domains: string[]; approach: string[] }
  source: string
  createdAt: number
}

export interface AuditEntry {
  at: number
  tool: string
  domain: string
  type: PermissionType | 'none'
  decision: 'allowed' | 'denied' | 'blocked' | 'skipped'
  via: 'grant' | 'prompt' | 'plan' | 'mode' | 'policy' | 'timeout'
  source: string
  note?: string
}
