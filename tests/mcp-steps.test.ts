import { describe, expect, it } from 'vitest'
import { parseSteps, type Step } from '../mcp/steps'

const one = (line: string): Step | string => {
  const steps = parseSteps(line)
  return typeof steps === 'string' ? steps : steps[0]
}

describe('step language', () => {
  it('reads one step per line', () => {
    const steps = parseSteps('open Google Chrome\nkey cmd+t\ntype en.wikipedia.org\nkey return')
    expect(steps).toEqual([
      { action: 'activate_app', name: 'Google Chrome' },
      { action: 'press_key', key: 't', modifiers: ['cmd'] },
      { action: 'type_text', text: 'en.wikipedia.org' },
      { action: 'press_key', key: 'return', modifiers: [] }
    ])
  })

  it('takes ids, visible text and points as targets', () => {
    expect(one('click 12')).toEqual({ action: 'click', at: '12' })
    expect(one('click "Sign in"')).toEqual({ action: 'click', at: 'Sign in' })
    expect(one('rclick 40,60')).toEqual({ action: 'click', button: 'right', at: '40,60' })
    expect(one('drag drag handle > drop zone')).toEqual({
      action: 'drag',
      at: 'drag handle',
      to: 'drop zone'
    })
  })

  it('types exactly what follows, spaces and symbols included', () => {
    expect(one('type  a > b + "c" ')).toEqual({ action: 'type_text', text: ' a > b + "c" ' })
  })

  it('reads key combinations', () => {
    expect(one('key cmd+shift+g')).toMatchObject({ key: 'g', modifiers: ['cmd', 'shift'] })
    expect(one('key command++')).toMatchObject({ key: '+', modifiers: ['cmd'] })
    expect(parseSteps('key tab tab return')).toHaveLength(3)
  })

  it('reads amounts and durations', () => {
    expect(one('scroll down 600 at 12')).toMatchObject({ direction: 'down', amount: 600, at: '12' })
    expect(one('hold 12 1500ms')).toMatchObject({ action: 'drag', at: '12', hold_ms: 1500 })
    expect(one('point 12 Type your password')).toMatchObject({
      at: '12',
      text: 'Type your password'
    })
  })

  it('does nothing at all when one line is unreadable', () => {
    expect(parseSteps('click 1\nfrobnicate 2')).toBe(
      'cannot read step "frobnicate 2", so nothing was done'
    )
    expect(parseSteps('scroll sideways')).toMatch(/nothing was done/)
    expect(parseSteps('type')).toMatch(/nothing was done/)
    expect(parseSteps('')).toBe('no steps given')
  })

  it('treats enter as return, which is what waits for a page', () => {
    expect(parseSteps('key enter')).toEqual(parseSteps('key return'))
  })

  it('reads what to mark and the label for it', () => {
    expect(parseSteps('circle 12 Cheapest: €51\npoint "Log in" Yours to do')).toEqual([
      { action: 'circle', at: '12', text: 'Cheapest: €51' },
      { action: 'point', at: 'Log in', text: 'Yours to do' }
    ])
  })
})
