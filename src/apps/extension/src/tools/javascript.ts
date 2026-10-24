import { send } from '../cdp/debugger'
import { ToolError } from '../shared/errors'
import { prepareTab, result } from './common'
import { defineTool } from './types'

const MAX_RESULT = 20000

function truncate(s: string): string {
  return s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)}\n… (truncated, ${s.length} characters total)` : s
}

export const javascriptTool = defineTool<{ action?: string; text: string; tabId?: number }>({
  name: 'javascript_tool',
  async execute({ text: code, tabId }) {
    const tab = await prepareTab(tabId)
    const group = `openchrome-js-${Date.now()}`
    const res = await send<any>(tab.id, 'Runtime.evaluate', {
      expression: code,
      replMode: true,
      awaitPromise: true,
      userGesture: true,
      returnByValue: false,
      objectGroup: group,
    })
    try {
      if (res.exceptionDetails) {
        const d = res.exceptionDetails
        const msg = d.exception?.description ?? d.text ?? 'Script error'
        throw new ToolError('script_error', truncate(msg))
      }
      const r = res.result
      let out: string
      if (r.type === 'undefined') out = 'undefined'
      else if (r.type === 'string') out = JSON.stringify(r.value)
      else if (r.type !== 'object' || r.subtype === 'null') out = r.unserializableValue ?? String(r.value ?? r.description)
      else if (r.subtype === 'node' || r.subtype === 'error' || r.subtype === 'regexp' || r.subtype === 'date') out = r.description
      else {
        const ser = await send<any>(tab.id, 'Runtime.callFunctionOn', {
          objectId: r.objectId,
          functionDeclaration: `function () {
            const seen = new WeakSet();
            try {
              return JSON.stringify(this, (k, v) => {
                if (typeof v === 'object' && v !== null) {
                  if (v instanceof Node) return '[' + (v.nodeName || 'Node').toLowerCase() + ']';
                  if (seen.has(v)) return '[Circular]';
                  seen.add(v);
                }
                if (typeof v === 'function') return '[Function]';
                if (typeof v === 'bigint') return v.toString() + 'n';
                return v;
              }, 2);
            } catch (e) { return String(this); }
          }`,
          returnByValue: true,
        })
        out = ser.result?.value ?? r.description
      }
      return result(tab.id, truncate(out))
    } finally {
      void send(tab.id, 'Runtime.releaseObjectGroup', { objectGroup: group }).catch(() => undefined)
    }
  },
})
