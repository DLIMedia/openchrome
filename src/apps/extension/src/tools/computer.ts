import { callContent } from '../background/content'
import { sleep } from '../background/tabs'
import { click, drag, mouseMove, pressKeys, typeText, wheel, type MouseButton } from '../cdp/input'
import { parseModifiers, type Modifier } from '../cdp/keys'
import { capture, getViewport, toCss, toScreenshot } from '../cdp/screenshot'
import { DialogInterrupt } from '../cdp/debugger'
import type { ElementPoint } from '../content/elements'
import { ToolError } from '../shared/errors'
import type { ImageContent } from '../shared/protocol'
import { prepareTab, result } from './common'
import { recordAction } from './gif'
import { defineTool } from './types'

export type ComputerAction =
  | 'screenshot'
  | 'left_click'
  | 'right_click'
  | 'middle_click'
  | 'double_click'
  | 'triple_click'
  | 'hover'
  | 'left_click_drag'
  | 'type'
  | 'key'
  | 'scroll'
  | 'scroll_to'
  | 'zoom'
  | 'wait'

export interface ComputerArgs {
  action: ComputerAction
  tabId?: number
  coordinate?: [number, number]
  ref?: string
  start_coordinate?: [number, number]
  text?: string
  modifiers?: string
  repeat?: number
  scroll_direction?: 'up' | 'down' | 'left' | 'right'
  scroll_amount?: number
  region?: [number, number, number, number]
  duration?: number
}

/** Permission type needed for each action (used by the permission manager). */
export function computerPermission(action: ComputerAction): 'read' | 'click' | 'type' | 'none' {
  switch (action) {
    case 'screenshot':
    case 'scroll':
    case 'scroll_to':
    case 'zoom':
      return 'read'
    case 'type':
    case 'key':
      return 'type'
    case 'wait':
      return 'none'
    default:
      return 'click'
  }
}

async function screenshotContent(tabId: number): Promise<{ image: ImageContent; note: string }> {
  const shot = await capture(tabId)
  const vp = shot.viewport
  const scaled = shot.width !== vp.width
  return {
    image: { type: 'image', data: shot.data, mimeType: shot.mimeType },
    note: `Screenshot of tab ${tabId} (${shot.width}x${shot.height}${scaled ? `, scaled from a ${vp.width}x${vp.height} viewport` : ''}; imageId ${shot.imageId}).`,
  }
}

interface Target {
  css: [number, number]
  shot: [number, number]
  label: string
  coveredBy?: string
}

async function resolveTarget(tabId: number, args: ComputerArgs, purpose: string): Promise<Target> {
  if (args.ref) {
    const p = await callContent<ElementPoint>(tabId, { oc: 'element_point', ref: args.ref, scroll: true })
    if (!p.inViewport) throw new ToolError('element_not_found', `${args.ref} (${p.description}) could not be scrolled into view.`)
    return { css: [p.x, p.y], shot: await toScreenshot(tabId, [p.x, p.y]), label: `${args.ref} (${p.description})`, coveredBy: p.coveredBy }
  }
  if (!args.coordinate) throw new ToolError('invalid_args', `${purpose} needs coordinate [x, y] or ref.`)
  const css = await toCss(tabId, args.coordinate)
  const vp = await getViewport(tabId)
  if (css[0] < 0 || css[1] < 0 || css[0] > vp.width || css[1] > vp.height) {
    throw new ToolError('invalid_args', `Coordinate (${args.coordinate.join(', ')}) is outside the screenshot. Take a new screenshot to see current bounds.`)
  }
  let label = `(${args.coordinate.join(', ')})`
  const at = await callContent<string | null>(tabId, { oc: 'element_at', x: css[0], y: css[1] }).catch(() => null)
  if (at) label += ` on ${at}`
  return { css, shot: [args.coordinate[0], args.coordinate[1]], label }
}

function mods(spec: string | undefined): Modifier[] {
  try {
    return parseModifiers(spec)
  } catch (err) {
    throw new ToolError('invalid_args', (err as Error).message)
  }
}

async function urlChangeNote(tabId: number, before: string | undefined): Promise<string> {
  await sleep(150)
  const after = await chrome.tabs.get(tabId).catch(() => undefined)
  if (after?.url && before && after.url !== before) return ` The page navigated to ${after.url}.`
  return ''
}

export const computer = defineTool<ComputerArgs>({
  name: 'computer',
  async execute(args) {
    try {
      return await run(args)
    } catch (err) {
      if (!(err instanceof DialogInterrupt)) throw err
      const tabId = args.tabId ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id ?? -1
      const d = err.dialog
      return result(
        tabId,
        `The ${args.action} action opened a JavaScript ${d.type} dialog: "${d.message}". The page is blocked until it is answered; use handle_dialog with accept true or false.`,
      )
    }
  },
})

async function run(args: ComputerArgs) {
  const action = args.action
  if (action === 'wait') {
    const seconds = Math.min(args.duration ?? 1, 30)
    const tab = await prepareTab(args.tabId)
    await sleep(seconds * 1000)
    return result(tab.id, `Waited ${seconds} second${seconds === 1 ? '' : 's'}.`)
  }

  const tab = await prepareTab(args.tabId, { activate: true })
  const tabId = tab.id

  switch (action) {
    case 'screenshot': {
      const { image, note } = await screenshotContent(tabId)
      return result(tabId, note, [image])
    }

    case 'zoom': {
      if (!args.region) throw new ToolError('invalid_args', 'zoom needs region [x0, y0, x1, y1].')
      const [x0, y0, x1, y1] = args.region
      if (x1 <= x0 || y1 <= y0) throw new ToolError('invalid_args', 'region must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0.')
      const [cx0, cy0] = await toCss(tabId, [x0, y0])
      const [cx1, cy1] = await toCss(tabId, [x1, y1])
      const shot = await capture(tabId, { x: cx0, y: cy0, width: cx1 - cx0, height: cy1 - cy0 })
      return result(tabId, `Zoomed view of region [${args.region.join(', ')}] at ${shot.width}x${shot.height} (imageId ${shot.imageId}). Coordinates in this image do not map to the page; use the full screenshot for clicking.`, [
        { type: 'image', data: shot.data, mimeType: shot.mimeType },
      ])
    }

    case 'left_click':
    case 'right_click':
    case 'middle_click':
    case 'double_click':
    case 'triple_click': {
      const target = await resolveTarget(tabId, args, action)
      const button: MouseButton = action === 'right_click' ? 'right' : action === 'middle_click' ? 'middle' : 'left'
      const clickCount = action === 'double_click' ? 2 : action === 'triple_click' ? 3 : 1
      const before = (await chrome.tabs.get(tabId)).url
      await click(tabId, target.css[0], target.css[1], { button, clickCount, modifiers: mods(args.modifiers) })
      const verb = { left_click: 'Clicked', right_click: 'Right-clicked', middle_click: 'Middle-clicked', double_click: 'Double-clicked', triple_click: 'Triple-clicked' }[action]
      let text = `${verb} ${target.label}${args.modifiers ? ` holding ${args.modifiers}` : ''}.`
      await recordAction(tabId, `${verb} ${target.label}`, target.css)
      if (target.coveredBy) text += ` Warning: the element was covered by ${target.coveredBy}, which may have received the click.`
      text += await urlChangeNote(tabId, before)
      return result(tabId, text)
    }

    case 'hover': {
      const target = await resolveTarget(tabId, args, 'hover')
      await mouseMove(tabId, target.css[0], target.css[1])
      await sleep(200)
      return result(tabId, `Hovering over ${target.label}.`)
    }

    case 'left_click_drag': {
      if (!args.start_coordinate || !args.coordinate) throw new ToolError('invalid_args', 'left_click_drag needs start_coordinate and coordinate.')
      const from = await toCss(tabId, args.start_coordinate)
      const to = await toCss(tabId, args.coordinate)
      await drag(tabId, from, to, mods(args.modifiers))
      await recordAction(tabId, 'Dragged', undefined, [from, to])
      return result(tabId, `Dragged from (${args.start_coordinate.join(', ')}) to (${args.coordinate.join(', ')}).`)
    }

    case 'type': {
      if (args.text === undefined || args.text === '') throw new ToolError('invalid_args', 'type needs text.')
      if (args.ref || args.coordinate) {
        const target = await resolveTarget(tabId, args, 'type')
        await click(tabId, target.css[0], target.css[1])
      }
      await typeText(tabId, args.text)
      await recordAction(tabId, `Typed "${args.text.length > 40 ? args.text.slice(0, 39) + '…' : args.text}"`)
      return result(tabId, `Typed ${args.text.length} character${args.text.length === 1 ? '' : 's'}.`)
    }

    case 'key': {
      if (!args.text) throw new ToolError('invalid_args', 'key needs text, e.g. "Enter" or "ctrl+a".')
      const before = (await chrome.tabs.get(tabId)).url
      let count: number
      try {
        count = await pressKeys(tabId, args.text, args.repeat ?? 1)
      } catch (err) {
        if (err instanceof ToolError) throw err
        throw new ToolError('invalid_args', (err as Error).message)
      }
      await recordAction(tabId, `Pressed ${args.text}`)
      return result(tabId, `Pressed ${args.text}${(args.repeat ?? 1) > 1 ? ` ${args.repeat} times` : ''} (${count} key press${count === 1 ? '' : 'es'}).${await urlChangeNote(tabId, before)}`)
    }

    case 'scroll': {
      const dir = args.scroll_direction ?? 'down'
      const amount = args.scroll_amount ?? 3
      const vp = await getViewport(tabId)
      const at = args.coordinate ? await toCss(tabId, args.coordinate) : ([vp.width / 2, vp.height / 2] as [number, number])
      const delta = amount * 100
      const dx = dir === 'left' ? -delta : dir === 'right' ? delta : 0
      const dy = dir === 'up' ? -delta : dir === 'down' ? delta : 0
      await wheel(tabId, at[0], at[1], dx, dy)
      await sleep(350)
      const after = await getViewport(tabId)
      await recordAction(tabId, `Scrolled ${dir}`)
      const moved = after.scrollX !== vp.scrollX || after.scrollY !== vp.scrollY
      const { image, note } = await screenshotContent(tabId)
      const text = `Scrolled ${dir} by ${amount}${moved ? ` (page now at x=${Math.round(after.scrollX)}, y=${Math.round(after.scrollY)})` : ' (the page itself did not move; an inner scroll area may have)'}. ${note}`
      return result(tabId, text, [image])
    }

    case 'scroll_to': {
      if (!args.ref) throw new ToolError('invalid_args', 'scroll_to needs ref.')
      const p = await callContent<ElementPoint>(tabId, { oc: 'scroll_to', ref: args.ref })
      const shot = await toScreenshot(tabId, [p.x, p.y])
      return result(tabId, `Scrolled ${args.ref} (${p.description}) into view; its center is now at (${shot[0]}, ${shot[1]}).`)
    }
  }
  throw new ToolError('invalid_args', `Unknown action "${String(action)}".`)
}

