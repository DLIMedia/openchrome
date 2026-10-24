import type { Filter } from './a11y'
import type { FileSpec } from './elements'

// Messages between the service worker and the content script.
export type ContentRequest =
  | { oc: 'ping' }
  | { oc: 'get_page_text'; maxChars: number }
  | { oc: 'read_page'; filter: Filter; depth: number; maxChars: number; refId?: string }
  | { oc: 'element_point'; ref: string; scroll: boolean }
  | { oc: 'scroll_to'; ref: string }
  | { oc: 'element_at'; x: number; y: number }
  | { oc: 'form_input'; ref: string; value: unknown }
  | { oc: 'find'; query: string; limit: number }
  | { oc: 'tree_for_model'; maxChars: number }
  | { oc: 'set_files'; ref: string; files: FileSpec[] }
  | { oc: 'drop_files'; x: number; y: number; files: FileSpec[] }
  | { oc: 'mark_ref'; ref: string; token: string }
  | { oc: 'page_info' }
  | { oc: 'sensitive_target'; ref?: string }
  | { oc: 'record_start' }
  | { oc: 'record_stop' }

export type ContentResponse<T> = { ok: true; data: T } | { ok: false; code: string; message: string }

export interface PageText {
  title: string
  url: string
  source: string
  text: string
  truncated: boolean
  totalChars: number
}

export interface ReadPageResult {
  text: string
  overflow: boolean
  chars: number
  nodeCount: number
  url: string
  title: string
  viewport: { width: number; height: number; scrollX: number; scrollY: number; scrollHeight: number }
}

export interface PageInfo {
  url: string
  title: string
  viewport: { width: number; height: number; scrollX: number; scrollY: number; scrollHeight: number }
}

export interface SensitiveInfo {
  sensitive: boolean
  kind?: string
  label?: string
}
