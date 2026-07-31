import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AutomationEngine, type SpawnedTaskParams } from '../src/main/automations/engine'
import { computeAutomationRunTime } from '../src/shared/automations'
import type { ExternalTask } from '../src/shared/integrations'

function makeTask(overrides: Partial<ExternalTask> = {}): ExternalTask {
  return {
    id: 't1',
    provider: 'asana',
    kind: 'task',
    key: null,
    title: 'Fix the thing',
    notes: 'Details here.',
    url: 'https://app.asana.com/0/1/t1',
    project: 'Webapp',
    section: null,
    dueOn: null,
    ...overrides
  }
}

describe('computeAutomationRunTime', () => {
  it('immediately = now', () => {
    const now = new Date(2026, 5, 11, 14, 30)
    expect(computeAutomationRunTime('immediately', now)).toBe(now.getTime())
  })

  it('next-morning rolls to tomorrow 9am when it is already afternoon', () => {
    const now = new Date(2026, 5, 11, 14, 30)
    const t = new Date(computeAutomationRunTime('next-morning', now))
    expect(t.getDate()).toBe(12)
    expect(t.getHours()).toBe(9)
  })

  it('next-morning stays today when it is before 9am', () => {
    const now = new Date(2026, 5, 11, 7, 0)
    const t = new Date(computeAutomationRunTime('next-morning', now))
    expect(t.getDate()).toBe(11)
    expect(t.getHours()).toBe(9)
  })
})

describe('AutomationEngine', () => {
  let fetchTasks: ReturnType<typeof vi.fn>
  let spawnTask: ReturnType<typeof vi.fn>
  let onChange: ReturnType<typeof vi.fn>
  let engine: AutomationEngine

  beforeEach(() => {
    fetchTasks = vi.fn()
    spawnTask = vi.fn()
    onChange = vi.fn()
    engine = new AutomationEngine({
      fetchTasks: fetchTasks as never,
      spawnTask: spawnTask as never,
      onChange: onChange as never
    })
  })

  const newRule = (overrides = {}): ReturnType<AutomationEngine['create']> =>
    engine.create({
      provider: 'asana',
      projectFilter: '',
      cwd: '/repo',
      instructions: '',
      workflowStepIds: ['branch'],
      timing: 'immediately',
      ...overrides
    })

  it('first poll baselines the backlog without spawning anything', async () => {
    newRule()
    fetchTasks.mockResolvedValue([makeTask({ id: 'a' }), makeTask({ id: 'b' })])

    await engine.tick()

    expect(spawnTask).not.toHaveBeenCalled()
    const rule = engine.list()[0]
    expect(rule.baselined).toBe(true)
    expect(rule.seenIds).toEqual(['asana:a', 'asana:b'])
  })

  it('spawns a composed task for items that appear after the baseline', async () => {
    newRule()
    fetchTasks.mockResolvedValue([makeTask({ id: 'a' })])
    await engine.tick()

    fetchTasks.mockResolvedValue([
      makeTask({ id: 'a' }),
      makeTask({ id: 'b', title: 'New bug', key: null })
    ])
    await engine.tick()

    expect(spawnTask).toHaveBeenCalledTimes(1)
    const params = spawnTask.mock.calls[0][0] as SpawnedTaskParams
    expect(params.title).toBe('New bug')
    expect(params.cwd).toBe('/repo')
    expect(params.prompt).toContain('You are working on this Asana task:')
    expect(params.prompt).toContain('Developer workflow')
    expect(engine.list()[0].spawnedCount).toBe(1)
  })

  it('never spawns the same item twice', async () => {
    newRule()
    fetchTasks.mockResolvedValue([])
    await engine.tick()

    fetchTasks.mockResolvedValue([makeTask({ id: 'x' })])
    await engine.tick()
    await engine.tick()

    expect(spawnTask).toHaveBeenCalledTimes(1)
  })

  it('prefixes the title with the reference key when there is one', async () => {
    newRule({ provider: 'github' })
    fetchTasks.mockResolvedValue([])
    await engine.tick()
    fetchTasks.mockResolvedValue([
      makeTask({ id: 'i1', provider: 'github', kind: 'issue', key: '#7', title: 'Crash on boot' })
    ])
    await engine.tick()

    expect((spawnTask.mock.calls[0][0] as SpawnedTaskParams).title).toBe('#7 Crash on boot')
  })

  it('applies the project filter case-insensitively', async () => {
    newRule({ projectFilter: 'webapp' })
    fetchTasks.mockResolvedValue([])
    await engine.tick()

    fetchTasks.mockResolvedValue([
      makeTask({ id: 'in', project: 'Webapp' }),
      makeTask({ id: 'out', project: 'Marketing site' })
    ])
    await engine.tick()

    expect(spawnTask).toHaveBeenCalledTimes(1)
    expect((spawnTask.mock.calls[0][0] as SpawnedTaskParams).task.id).toBe('in')
  })

  it('skips disabled rules and survives fetch failures', async () => {
    const rule = newRule()
    engine.update(rule.id, { enabled: false })
    fetchTasks.mockRejectedValue(new Error('expired'))

    await engine.tick()
    expect(fetchTasks).not.toHaveBeenCalled()

    engine.update(rule.id, { enabled: true })
    await engine.tick()
    expect(fetchTasks).toHaveBeenCalledTimes(1)
    expect(spawnTask).not.toHaveBeenCalled()
    // A failed poll must not count as a baseline.
    expect(engine.list()[0].baselined).toBe(false)
  })
})
