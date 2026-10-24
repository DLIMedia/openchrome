import type { ContentRequest, ContentResponse, PageInfo, ReadPageResult } from './messages'
import { getPageText } from './pageText'
import { generateTree } from './a11y'
import { dropFiles, elementAt, elementPoint, scrollToRef, setInputFiles } from './elements'
import { setFormValue } from './forms'
import { findElements, treeForModel } from './find'
import { resolveRef } from './refs'
import { sensitiveTarget } from './sensitive'
import { startRecording, stopRecording } from './recorder'

declare global {
  interface Window {
    __openchromeContent?: boolean
  }
}

function viewport(): PageInfo['viewport'] {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    scrollX: Math.round(window.scrollX),
    scrollY: Math.round(window.scrollY),
    scrollHeight: document.documentElement.scrollHeight,
  }
}

function handle(msg: ContentRequest): unknown {
  switch (msg.oc) {
    case 'ping':
      return { url: location.href }
    case 'page_info':
      return { url: location.href, title: document.title, viewport: viewport() } satisfies PageInfo
    case 'get_page_text':
      return getPageText(msg.maxChars)
    case 'read_page': {
      const tree = generateTree({ filter: msg.filter, depth: msg.depth, maxChars: msg.maxChars, refId: msg.refId })
      return {
        text: tree.text,
        overflow: tree.overflow,
        chars: tree.chars,
        nodeCount: tree.nodes.length,
        url: location.href,
        title: document.title,
        viewport: viewport(),
      } satisfies ReadPageResult
    }
    case 'element_point':
      return elementPoint(msg.ref, msg.scroll)
    case 'scroll_to':
      return scrollToRef(msg.ref)
    case 'element_at':
      return elementAt(msg.x, msg.y) ?? null
    case 'form_input':
      return setFormValue(msg.ref, msg.value)
    case 'find':
      return findElements(msg.query, msg.limit)
    case 'tree_for_model':
      return treeForModel(msg.maxChars)
    case 'set_files':
      return setInputFiles(msg.ref, msg.files)
    case 'drop_files':
      return dropFiles(msg.x, msg.y, msg.files)
    case 'record_start':
      startRecording()
      return true
    case 'record_stop':
      stopRecording()
      return true
    case 'sensitive_target':
      return sensitiveTarget(msg.ref)
    case 'mark_ref': {
      // Lets the service worker locate the element through CDP (file_upload).
      const el = resolveRef(msg.ref)
      el.setAttribute('data-openchrome-mark', msg.token)
      setTimeout(() => el.removeAttribute('data-openchrome-mark'), 10000)
      return { tag: el.tagName.toLowerCase(), type: (el as HTMLInputElement).type ?? null }
    }
  }
}

if (!window.__openchromeContent) {
  window.__openchromeContent = true
  chrome.runtime.onMessage.addListener((msg: ContentRequest, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object' || !('oc' in msg)) return false
    Promise.resolve()
      .then(() => handle(msg))
      .then(
        (data) => sendResponse({ ok: true, data } satisfies ContentResponse<unknown>),
        (err: unknown) => {
          const e = err as { code?: string; message?: string }
          sendResponse({ ok: false, code: e.code ?? 'script_error', message: e.message ?? String(err) } satisfies ContentResponse<unknown>)
        },
      )
    return true
  })
}
