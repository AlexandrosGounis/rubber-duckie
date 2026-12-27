import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Screen {
  front: string
  typed: string[]
}

const screen = vi.hoisted((): Screen => ({ front: 'Finder', typed: [] }))
vi.mock('../mcp/native', () => {
  const capture = (): object => ({
    frontmostApp: screen.front,
    screen: { width: 1000, height: 800 },
    elements: []
  })
  const mac = {
    capture,
    captureAll: capture,
    frontmostApp: () => screen.front,
    getMousePos: () => ({ x: 0, y: 0 }),
    pressKey: (k: string) => !!screen.typed.push(`<${k}>`),
    typeText: (t: string) => void screen.typed.push(t),
    activateApp: (name: string) => !!(screen.front = name)
  }
  return { mac }
})

import { emit } from '../mcp/feed'
import { mac } from '../mcp/native'
import { parseSteps } from '../mcp/steps'

describe('typing only where the agent is working', () => {
  let run: (script: string) => Promise<string | null>
  beforeEach(async () => {
    screen.front = 'Finder'
    screen.typed = []
    vi.resetModules()
    const { Runner } = await import('../mcp/runner')
    const runner = new Runner()
    run = async (script) => {
      const steps = parseSteps(script)
      if (typeof steps === 'string') return steps
      for (const s of steps) {
        const error = await runner.step(s)
        if (error) return error
      }
      return null
    }
  })

  it('types in the app it opened', async () => {
    expect(await run('open Safari\ntype hello')).toBeNull()
    expect(screen.typed).toEqual(['hello'])
  })

  it('does not type into the app the user switched to, even after reading it', async () => {
    await run('open Safari')
    screen.front = 'iTerm2'
    emit(mac.capture(), true)
    expect(await run('type rm\nkey return')).toMatch(/iTerm2 is in front, not Safari/)
    expect(screen.typed).toEqual([])
  })

  it('never types into a terminal it did not open', async () => {
    screen.front = 'iTerm2'
    expect(await run('type rm')).toMatch(/open the app to use first/)
    expect(await run('open iTerm2\ntype ls')).toBeNull()
    expect(screen.typed).toEqual(['ls'])
  })
  it('never touches the assistant it is run from, even when told to open it', async () => {
    screen.front = 'ChatGPT'
    expect(await run('type yes\nkey return')).toMatch(/ChatGPT is off limits/)
    expect(await run('open ChatGPT\nkey return')).toMatch(/ChatGPT is off limits/)
    expect(await run('open Safari\ntype hello')).toBeNull()
    expect(screen.typed).toEqual(['hello'])
  })
})
