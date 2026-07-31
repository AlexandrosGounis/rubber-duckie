import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { MonitoringAgent } from '../src/shared/agent-types'
import { AgentStatus } from '../src/shared/enums'

const spawnMock =
  vi.fn<
    (opts: {
      prompt: string
      cwd: string
      logPath: string
      onExit?: (code: number | null) => void
    }) => { pid: number | null; startedAt: number }
  >()

vi.mock('../src/main/claude/runner', () => ({
  spawnClaude: (opts: Parameters<typeof spawnMock>[0]) => spawnMock(opts)
}))

// Pre-flight enhancement is best-effort; null means "run the raw prompt".
const enhanceMock = vi.fn<(prompt: string, cwd: string) => Promise<string | null>>()

vi.mock('../src/main/claude/enhance', () => ({
  enhancePrompt: (prompt: string, cwd: string) => enhanceMock(prompt, cwd)
}))

const { AgentScheduler } = await import('../src/main/agents/scheduler')

const NOW = 1_700_000_000_000
const INTERVAL = 10_000

function makeAgent(overrides: Partial<MonitoringAgent> = {}): MonitoringAgent {
  return {
    id: 'agent-1',
    title: 'Test Task',
    prompt: 'echo hello',
    cwd: '/tmp/work',
    status: AgentStatus.Active,
    intervalMs: INTERVAL,
    createdAt: NOW,
    lastRunAt: null,
    executionLog: [],
    errorCount: 0,
    maxConsecutiveErrors: 5,
    scheduledTime: null,
    startTimestamp: NOW - INTERVAL + 1,
    finalTimestamp: null,
    skippedOccurrences: [],
    scheduleDays: [0, 1, 2, 3, 4, 5, 6],
    oneShot: false,
    ...overrides
  }
}

describe('AgentScheduler', () => {
  let onChange: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    onChange = vi.fn()
    spawnMock.mockReset()
    spawnMock.mockReturnValue({ pid: 1234, startedAt: NOW })
    enhanceMock.mockReset()
    enhanceMock.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('spawns claude when an occurrence fires', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())

    expect(spawnMock).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    // Scheduler nudges the prompt; the user portion still leads.
    expect(spawnMock.mock.calls[0][0].prompt.startsWith('echo hello')).toBe(true)
    expect(spawnMock.mock.calls[0][0].prompt).toContain('```nous-report')
    expect(spawnMock.mock.calls[0][0].cwd).toBe('/tmp/work')

    scheduler.stopAll()
  })

  it('recurring task fires repeatedly', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())

    await vi.advanceTimersByTimeAsync(1)
    await vi.advanceTimersByTimeAsync(INTERVAL)
    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(spawnMock).toHaveBeenCalledTimes(3)

    scheduler.stopAll()
  })

  it('passes logPath to spawnClaude', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(spawnMock.mock.calls[0][0].logPath).toBe(
      `/tmp/test-runs/agent-1/${spawnMock.mock.calls[0][0].logPath.split('/').pop()}`
    )
    expect(spawnMock.mock.calls[0][0].logPath).toMatch(/\/tmp\/test-runs\/agent-1\/\d+\.log$/)
    scheduler.stopAll()
  })

  it('fires onRunFinished hook when child exits', async () => {
    const onRunFinished = vi.fn()
    const scheduler = new AgentScheduler(onChange, {
      runsDir: '/tmp/test-runs',
      onRunFinished
    })
    let capturedOnExit: ((code: number | null) => void) | undefined
    spawnMock.mockImplementationOnce((opts) => {
      capturedOnExit = opts.onExit
      return { pid: 1, startedAt: NOW }
    })

    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)
    capturedOnExit!(0)
    expect(onRunFinished).toHaveBeenCalledTimes(1)
    expect(onRunFinished.mock.calls[0][1].exitCode).toBe(0)

    scheduler.stopAll()
  })

  it('one-shot task finalizes after first fire', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent({ oneShot: true }))

    await vi.advanceTimersByTimeAsync(1)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    const agent = scheduler.getAgent('agent-1')
    expect(agent?.status).toBe(AgentStatus.Completed)
    expect(agent?.finalTimestamp).not.toBeNull()

    await vi.advanceTimersByTimeAsync(INTERVAL * 3)
    expect(spawnMock).toHaveBeenCalledTimes(1)
  })

  it('pauseAgent halts the timer', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)

    scheduler.pauseAgent('agent-1')
    const callsAfterPause = spawnMock.mock.calls.length
    await vi.advanceTimersByTimeAsync(INTERVAL * 2)
    expect(spawnMock).toHaveBeenCalledTimes(callsAfterPause)
    expect(scheduler.getAgent('agent-1')?.status).toBe(AgentStatus.Paused)
  })

  it('resumeAgent restarts the timer', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)

    scheduler.pauseAgent('agent-1')
    scheduler.resumeAgent('agent-1')
    expect(scheduler.getAgent('agent-1')?.status).toBe(AgentStatus.Active)

    scheduler.stopAll()
  })

  it('records exit code on child exit', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    let capturedOnExit: ((code: number | null) => void) | undefined
    spawnMock.mockImplementationOnce((opts) => {
      capturedOnExit = opts.onExit
      return { pid: 999, startedAt: NOW }
    })

    scheduler.addAgent(makeAgent({ oneShot: true }))
    await vi.advanceTimersByTimeAsync(1)
    expect(capturedOnExit).toBeDefined()
    capturedOnExit!(0)

    const agent = scheduler.getAgent('agent-1')
    expect(agent?.executionLog).toHaveLength(1)
    expect(agent?.executionLog[0].exitCode).toBe(0)
    expect(agent?.executionLog[0].pid).toBe(999)

    scheduler.stopAll()
  })

  it('runNow fires immediately', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await scheduler.runNow('agent-1')
    expect(spawnMock).toHaveBeenCalledTimes(1)
    scheduler.stopAll()
  })

  it('skip removes a specific occurrence', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    const agent = makeAgent()
    scheduler.addAgent(agent)
    const firstOccurrence = agent.scheduledTime!
    scheduler.skip('agent-1', firstOccurrence)

    await vi.advanceTimersByTimeAsync(1)
    expect(spawnMock).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(spawnMock).toHaveBeenCalledTimes(1)

    scheduler.stopAll()
  })

  it('runs the enhanced prompt when pre-flight enhancement succeeds', async () => {
    enhanceMock.mockResolvedValue('Sharpened brief: do the thing properly')

    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)

    expect(enhanceMock).toHaveBeenCalledWith('echo hello', '/tmp/work')
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(
      spawnMock.mock.calls[0][0].prompt.startsWith('Sharpened brief: do the thing properly')
    ).toBe(true)
    expect(spawnMock.mock.calls[0][0].prompt).toContain('```nous-report')
    expect(scheduler.getAgent('agent-1')?.executionLog[0].enhancedPrompt).toBe(
      'Sharpened brief: do the thing properly'
    )

    scheduler.stopAll()
  })

  it('falls back to the raw prompt when enhancement fails', async () => {
    enhanceMock.mockResolvedValue(null)

    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)

    expect(spawnMock.mock.calls[0][0].prompt.startsWith('echo hello')).toBe(true)
    expect(scheduler.getAgent('agent-1')?.executionLog[0].enhancedPrompt).toBeUndefined()

    scheduler.stopAll()
  })

  it('does not spawn when the agent is deleted mid-enhancement', async () => {
    let resolveEnhance: (v: string | null) => void = () => {}
    enhanceMock.mockImplementation(
      () => new Promise<string | null>((resolve) => (resolveEnhance = resolve))
    )

    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)
    expect(enhanceMock).toHaveBeenCalledTimes(1)

    scheduler.deleteAgent('agent-1')
    resolveEnhance('too late')
    await vi.advanceTimersByTimeAsync(1)

    expect(spawnMock).not.toHaveBeenCalled()
    scheduler.stopAll()
  })

  it('stamps the self-graded score from the nous-report block on exit', async () => {
    const runsDir = mkdtempSync(join(tmpdir(), 'nous-sched-'))
    const scheduler = new AgentScheduler(onChange, { runsDir })
    let capturedOnExit: ((code: number | null) => void) | undefined
    let capturedLogPath = ''
    spawnMock.mockImplementationOnce((opts) => {
      capturedOnExit = opts.onExit
      capturedLogPath = opts.logPath
      return { pid: 4321, startedAt: NOW }
    })

    scheduler.addAgent(makeAgent({ oneShot: true }))
    await vi.advanceTimersByTimeAsync(1)

    const finalText = 'All done.\n\n```nous-report\nverdict: DONE\nscore: 8\nsummary: Fixed it\n```'
    mkdirSync(join(runsDir, 'agent-1'), { recursive: true })
    writeFileSync(
      capturedLogPath,
      JSON.stringify({
        type: 'result',
        subtype: 'success',
        result: finalText,
        num_turns: 3,
        total_cost_usd: 0.12,
        duration_ms: 5000,
        is_error: false,
        session_id: 's-1'
      }) + '\n'
    )
    capturedOnExit!(0)

    const log = scheduler.getAgent('agent-1')!.executionLog[0]
    expect(log.score).toBe(8)
    expect(log.verdict).toBe('DONE')
    expect(log.costUsd).toBe(0.12)

    scheduler.stopAll()
    rmSync(runsDir, { recursive: true, force: true })
  })

  it('backfills scores for finished runs on load, and pins null when unparseable', async () => {
    const runsDir = mkdtempSync(join(tmpdir(), 'nous-sched-'))
    const scheduler = new AgentScheduler(onChange, { runsDir })

    const withReport = join(runsDir, 'agent-1', '100.log')
    mkdirSync(join(runsDir, 'agent-1'), { recursive: true })
    writeFileSync(
      withReport,
      JSON.stringify({
        type: 'result',
        subtype: 'success',
        result: '```nous-report\nverdict: PARTIAL\nscore: 5\n```',
        is_error: false
      }) + '\n'
    )

    scheduler.loadAgents([
      makeAgent({
        oneShot: true,
        finalTimestamp: 100,
        status: AgentStatus.Completed,
        executionLog: [
          { scheduledFor: 100, startedAt: 100, finishedAt: 200, exitCode: 0, logPath: withReport },
          // Log file gone — backfill should pin an explicit null, not retry forever.
          {
            scheduledFor: 300,
            startedAt: 300,
            finishedAt: 400,
            exitCode: 0,
            logPath: join(runsDir, 'agent-1', 'missing.log')
          }
        ]
      })
    ])

    const logs = scheduler.getAgent('agent-1')!.executionLog
    expect(logs[0].score).toBe(5)
    expect(logs[0].verdict).toBe('PARTIAL')
    expect(logs[1].score).toBeNull()

    scheduler.stopAll()
    rmSync(runsDir, { recursive: true, force: true })
  })

  it('counts spawn errors and pauses after too many', async () => {
    spawnMock.mockImplementation(() => {
      throw new Error('claude not found')
    })

    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent({ maxConsecutiveErrors: 3 }))

    await vi.advanceTimersByTimeAsync(1)
    await vi.advanceTimersByTimeAsync(INTERVAL)
    await vi.advanceTimersByTimeAsync(INTERVAL)

    const agent = scheduler.getAgent('agent-1')
    expect(agent?.status).toBe(AgentStatus.Error)
    expect(agent?.errorCount).toBe(3)
  })
})
