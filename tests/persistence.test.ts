import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { MonitoringAgent } from '../src/shared/agent-types'
import { AgentStatus } from '../src/shared/enums'

const files = new Map<string, string>()

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp/nous-test-tasks')
  }
}))

vi.mock('fs', () => ({
  existsSync: vi.fn((path: string) => files.has(path)),
  readFileSync: vi.fn((path: string) => {
    if (!files.has(path)) throw new Error('ENOENT')
    return files.get(path)!
  }),
  writeFileSync: vi.fn((path: string, data: string) => {
    files.set(path, data)
  }),
  mkdirSync: vi.fn()
}))

function makeAgent(overrides: Partial<MonitoringAgent> = {}): MonitoringAgent {
  return {
    id: 'task-1',
    title: 'Test Task',
    prompt: 'do the thing',
    cwd: '/tmp/work',
    status: AgentStatus.Active,
    intervalMs: 86_400_000,
    createdAt: Date.now(),
    lastRunAt: null,
    executionLog: [],
    errorCount: 0,
    maxConsecutiveErrors: 5,
    scheduledTime: null,
    startTimestamp: Date.now(),
    finalTimestamp: null,
    skippedOccurrences: [],
    scheduleDays: [1, 2, 3, 4, 5],
    oneShot: false,
    ...overrides
  }
}

describe('persistence', () => {
  beforeEach(() => {
    files.clear()
    vi.clearAllMocks()
  })

  it('returns empty array when no file exists', async () => {
    const { loadAgents } = await import('../src/main/agents/persistence')
    expect(loadAgents()).toEqual([])
  })

  it('round-trips a task through save/load', async () => {
    const { loadAgents, saveAgents } = await import('../src/main/agents/persistence')
    const agent = makeAgent()
    saveAgents([agent])
    const loaded = loadAgents()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('task-1')
    expect(loaded[0].prompt).toBe('do the thing')
    expect(loaded[0].cwd).toBe('/tmp/work')
    expect(loaded[0].oneShot).toBe(false)
  })

  it('drops entries missing a prompt', async () => {
    const { loadAgents } = await import('../src/main/agents/persistence')
    files.set(
      '/tmp/nous-test-tasks/tasks.json',
      JSON.stringify([
        makeAgent(),
        { id: 'no-prompt', title: 'Nope' } // missing prompt
      ])
    )
    const loaded = loadAgents()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('task-1')
  })

  it('handles corrupt JSON gracefully', async () => {
    const { loadAgents } = await import('../src/main/agents/persistence')
    files.set('/tmp/nous-test-tasks/tasks.json', 'not json{{{')
    expect(loadAgents()).toEqual([])
  })

  it('handles non-array JSON gracefully', async () => {
    const { loadAgents } = await import('../src/main/agents/persistence')
    files.set('/tmp/nous-test-tasks/tasks.json', '{"foo": "bar"}')
    expect(loadAgents()).toEqual([])
  })

  it('falls back to legacy agents.json when tasks.json is missing', async () => {
    const { loadAgents } = await import('../src/main/agents/persistence')
    files.set('/tmp/nous-test-tasks/agents.json', JSON.stringify([makeAgent()]))
    const loaded = loadAgents()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].prompt).toBe('do the thing')
  })
})
