import { describe, expect, it } from 'vitest'
import { nextOccurrence, slugify } from '../src/shortcuts/store'
import { describeSteps } from '../src/shortcuts/recorder'

describe('schedules', () => {
  const at = (s: string) => new Date(s)

  it('daily: later today or tomorrow', () => {
    expect(nextOccurrence({ enabled: true, frequency: 'daily', time: '09:30' }, at('2026-10-24T08:00:00')).toString()).toBe(at('2026-10-24T09:30:00').toString())
    expect(nextOccurrence({ enabled: true, frequency: 'daily', time: '09:30' }, at('2026-10-24T09:30:00')).toString()).toBe(at('2026-10-25T09:30:00').toString())
  })

  it('weekly: next matching weekday', () => {
    // 2026-10-24 is a Saturday.
    expect(nextOccurrence({ enabled: true, frequency: 'weekly', time: '08:00', weekday: 1 }, at('2026-10-24T12:00:00')).toString()).toBe(at('2026-10-26T08:00:00').toString())
    expect(nextOccurrence({ enabled: true, frequency: 'weekly', time: '08:00', weekday: 6 }, at('2026-10-24T12:00:00')).toString()).toBe(at('2026-10-31T08:00:00').toString())
  })

  it('monthly: clamps to the last day of short months', () => {
    expect(nextOccurrence({ enabled: true, frequency: 'monthly', time: '07:00', day: 31 }, at('2026-11-01T00:00:00')).toString()).toBe(at('2026-11-30T07:00:00').toString())
    expect(nextOccurrence({ enabled: true, frequency: 'monthly', time: '07:00', day: 15 }, at('2026-10-20T00:00:00')).toString()).toBe(at('2026-11-15T07:00:00').toString())
  })

  it('yearly', () => {
    expect(nextOccurrence({ enabled: true, frequency: 'yearly', time: '10:00', month: 2, day: 29 }, at('2026-10-24T00:00:00')).toString()).toBe(at('2027-02-28T10:00:00').toString())
  })
})

describe('shortcut helpers', () => {
  it('slugifies commands', () => {
    expect(slugify('/Weekly Report!')).toBe('weekly-report')
    expect(slugify('***')).toBe('shortcut')
  })

  it('describes recorded steps', () => {
    expect(
      describeSteps([
        { kind: 'navigate', url: 'https://a.test/', at: 0 },
        { kind: 'input', target: 'textbox "Email"', value: 'x@y.z', url: '', at: 0 },
        { kind: 'click', target: 'button "Send"', url: '', at: 0 },
        { kind: 'key', key: 'Enter', target: 'textbox "Search"', url: '', at: 0 },
      ]),
    ).toEqual(['Go to https://a.test/', 'Set textbox "Email" to "x@y.z"', 'Click button "Send"', 'Press Enter in textbox "Search"'])
  })
})
