import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { MonitoringAgent } from '../src/shared/agent-types'
import { AgentStatus } from '../src/shared/enums'
import { parseChatSegments } from '../src/shared/stream-log'
import { stripReportBlocks } from '../src/shared/run-report'

interface SpawnOpts {
  prompt: string
  cwd: string
  logPath: string
  sessionId?: string
  resumeSessionId?: string
  model?: string | null
  effort?: string | null
  onExit?: (code: number | null) => void
}

const spawnMock = vi.fn<(opts: SpawnOpts) => { pid: number | null; startedAt: number }>()

vi.mock('../src/main/claude/runner', () => ({
  spawnClaude: (opts: SpawnOpts) => spawnMock(opts)
}))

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

describe('task-level sessions', () => {
  let onChange: ReturnType<typeof vi.fn>
  let capturedOnExit: ((code: number | null) => void) | undefined

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    onChange = vi.fn()
    capturedOnExit = undefined
    spawnMock.mockReset()
    spawnMock.mockImplementation((opts) => {
      capturedOnExit = opts.onExit
      return { pid: 1234, startedAt: NOW }
    })
    enhanceMock.mockReset()
    enhanceMock.mockResolvedValue(null)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('first run pins a fresh session id on the task', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)

    expect(spawnMock).toHaveBeenCalledTimes(1)
    const opts = spawnMock.mock.calls[0][0]
    expect(opts.sessionId).toBeTruthy()
    expect(opts.resumeSessionId).toBeUndefined()

    const agent = scheduler.getAgent('agent-1')!
    expect(agent.sessionId).toBe(opts.sessionId)
    expect(agent.executionLog[0].sessionId).toBe(opts.sessionId)
    expect(agent.executionLog[0].prompt).toBe('echo hello')

    scheduler.stopAll()
  })

  it('later occurrences resume the task session and skip enhancement', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(enhanceMock).toHaveBeenCalledTimes(1)
    const first = spawnMock.mock.calls[0][0]
    capturedOnExit!(0)

    await vi.advanceTimersByTimeAsync(INTERVAL)
    expect(spawnMock).toHaveBeenCalledTimes(2)
    const second = spawnMock.mock.calls[1][0]
    expect(second.resumeSessionId).toBe(first.sessionId)
    expect(second.sessionId).toBeUndefined()
    // No second enhancement — the session already has the context.
    expect(enhanceMock).toHaveBeenCalledTimes(1)

    scheduler.stopAll()
  })

  it('continueSession sends the raw message into the existing session', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)
    const sessionId = spawnMock.mock.calls[0][0].sessionId
    capturedOnExit!(0)

    const result = scheduler.continueSession('agent-1', 'now also fix the tests')
    expect(result.success).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(2)
    const opts = spawnMock.mock.calls[1][0]
    expect(opts.resumeSessionId).toBe(sessionId)
    // Chat messages go through verbatim — no nous-report nudge.
    expect(opts.prompt).toBe('now also fix the tests')

    const agent = scheduler.getAgent('agent-1')!
    const followUp = agent.executionLog[agent.executionLog.length - 1]
    expect(followUp.prompt).toBe('now also fix the tests')
    expect(followUp.sessionId).toBe(sessionId)

    scheduler.stopAll()
  })

  it('continueSession refuses while a run is in flight', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent())
    await vi.advanceTimersByTimeAsync(1)
    // No exit yet — run 1 is still going.
    const result = scheduler.continueSession('agent-1', 'too soon')
    expect(result.success).toBe(false)
    expect(spawnMock).toHaveBeenCalledTimes(1)

    scheduler.stopAll()
  })

  it('continueSession on a never-run task starts the session', () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent({ status: AgentStatus.Paused }))

    const result = scheduler.continueSession('agent-1', 'hello there')
    expect(result.success).toBe(true)
    expect(spawnMock).toHaveBeenCalledTimes(1)
    const opts = spawnMock.mock.calls[0][0]
    expect(opts.sessionId).toBeTruthy()
    expect(opts.resumeSessionId).toBeUndefined()
    expect(scheduler.getAgent('agent-1')!.sessionId).toBe(opts.sessionId)

    scheduler.stopAll()
  })

  it('runNow on a completed one-shot continues the session with the task prompt', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent({ oneShot: true }))
    await vi.advanceTimersByTimeAsync(1)
    const sessionId = spawnMock.mock.calls[0][0].sessionId
    capturedOnExit!(0)
    expect(scheduler.getAgent('agent-1')!.finalTimestamp).not.toBeNull()

    await scheduler.runNow('agent-1')
    expect(spawnMock).toHaveBeenCalledTimes(2)
    const opts = spawnMock.mock.calls[1][0]
    expect(opts.resumeSessionId).toBe(sessionId)
    expect(opts.prompt).toBe('echo hello')
    // Still a completed one-shot — the re-run does not revive the schedule.
    expect(scheduler.getAgent('agent-1')!.finalTimestamp).not.toBeNull()

    scheduler.stopAll()
  })

  it('passes the task model and effort to every spawn, including resumes', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(makeAgent({ model: 'opus', effort: 'xhigh' }))
    await vi.advanceTimersByTimeAsync(1)

    expect(spawnMock.mock.calls[0][0].model).toBe('opus')
    expect(spawnMock.mock.calls[0][0].effort).toBe('xhigh')
    capturedOnExit!(0)

    scheduler.continueSession('agent-1', 'keep going')
    expect(spawnMock.mock.calls[1][0].model).toBe('opus')
    expect(spawnMock.mock.calls[1][0].effort).toBe('xhigh')

    scheduler.stopAll()
  })

  it('adopts the session from old execution logs when the task predates task-level sessions', async () => {
    const scheduler = new AgentScheduler(onChange, { runsDir: '/tmp/test-runs' })
    scheduler.addAgent(
      makeAgent({
        sessionId: undefined,
        executionLog: [
          {
            scheduledFor: NOW - INTERVAL,
            startedAt: NOW - INTERVAL,
            finishedAt: NOW - INTERVAL + 5000,
            exitCode: 0,
            sessionId: 'legacy-session-id'
          }
        ]
      })
    )
    await vi.advanceTimersByTimeAsync(1)

    expect(spawnMock).toHaveBeenCalledTimes(1)
    expect(spawnMock.mock.calls[0][0].resumeSessionId).toBe('legacy-session-id')
    expect(scheduler.getAgent('agent-1')!.sessionId).toBe('legacy-session-id')

    scheduler.stopAll()
  })
})

describe('parseChatSegments', () => {
  it('keeps text and tool activity separate and ordered', () => {
    const log = [
      JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1', model: 'm' }),
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Let me check the tests.' }] }
      }),
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [{ type: 'tool_use', name: 'Bash', input: { command: 'yarn test' } }]
        }
      }),
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'All green.' }] }
      }),
      JSON.stringify({ type: 'result', result: 'All green.', is_error: false, num_turns: 2 })
    ].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.finished).toBe(true)
    expect(parsed.isError).toBe(false)
    expect(parsed.segments).toHaveLength(3)
    expect(parsed.segments[0]).toEqual({ kind: 'text', text: 'Let me check the tests.' })
    expect(parsed.segments[1].kind).toBe('tool')
    expect(parsed.segments[2]).toEqual({ kind: 'text', text: 'All green.' })
  })

  it('does not duplicate the result text when it repeats the last text block', () => {
    const log = [
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Done.' }] }
      }),
      JSON.stringify({ type: 'result', result: 'Done.', is_error: false })
    ].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.segments).toHaveLength(1)
  })

  it('appends the result text when it adds something new', () => {
    const log = [
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/a' } }] }
      }),
      JSON.stringify({ type: 'result', result: 'Summary of findings.', is_error: false })
    ].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.segments).toHaveLength(2)
    expect(parsed.segments[1]).toEqual({ kind: 'text', text: 'Summary of findings.' })
  })

  it('tolerates stderr noise and truncated tail lines', () => {
    const log = [
      'npm warn something',
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'Working on it.' }] }
      }),
      '{"type":"assistant","message":{"content":[{"type":"te' // truncated
    ].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.finished).toBe(false)
    expect(parsed.segments).toEqual([{ kind: 'text', text: 'Working on it.' }])
  })

  it('flags an error result', () => {
    const log = JSON.stringify({ type: 'result', subtype: 'error', is_error: true })
    const parsed = parseChatSegments(log)
    expect(parsed.finished).toBe(true)
    expect(parsed.isError).toBe(true)
  })

  it('surfaces in-flight token deltas as a trailing partial text segment', () => {
    const delta = (text: string): string =>
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }
      })
    const log = [delta('Looking at '), delta('the scheduler '), delta('now…')].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.finished).toBe(false)
    expect(parsed.segments).toEqual([
      { kind: 'text', text: 'Looking at the scheduler now…', partial: true }
    ])
  })

  it('drops the partial buffer once the complete assistant block arrives', () => {
    const log = [
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'All gr' } }
      }),
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'text', text: 'All green.' }] }
      })
    ].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.segments).toEqual([{ kind: 'text', text: 'All green.' }])
  })

  it('turns AskUserQuestion tool calls into structured question segments', () => {
    // Real shape captured from `claude -p --output-format stream-json`.
    const log = JSON.stringify({
      type: 'assistant',
      message: {
        content: [
          {
            type: 'tool_use',
            name: 'AskUserQuestion',
            input: {
              questions: [
                {
                  question: 'Which deployment strategy do you prefer?',
                  header: 'Strategy',
                  multiSelect: false,
                  options: [
                    { label: 'Option Alpha', description: 'The Alpha strategy.' },
                    { label: 'Option Beta', description: 'The Beta strategy.' }
                  ]
                }
              ]
            }
          }
        ]
      }
    })

    const parsed = parseChatSegments(log)
    expect(parsed.segments).toHaveLength(1)
    const seg = parsed.segments[0]
    expect(seg.kind).toBe('question')
    if (seg.kind === 'question') {
      expect(seg.questions[0].question).toBe('Which deployment strategy do you prefer?')
      expect(seg.questions[0].header).toBe('Strategy')
      expect(seg.questions[0].multiSelect).toBe(false)
      expect(seg.questions[0].options.map((o) => o.label)).toEqual(['Option Alpha', 'Option Beta'])
    }
  })

  it('falls back to a tool chip when AskUserQuestion input is malformed', () => {
    const log = JSON.stringify({
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { nonsense: true } }]
      }
    })

    const parsed = parseChatSegments(log)
    expect(parsed.segments).toHaveLength(1)
    expect(parsed.segments[0].kind).toBe('tool')
  })

  it('ignores thinking and tool-input deltas, and drops leftovers when finished', () => {
    const log = [
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hmm' } }
      }),
      JSON.stringify({
        type: 'stream_event',
        event: {
          type: 'content_block_delta',
          delta: { type: 'input_json_delta', partial_json: '{"a"' }
        }
      }),
      JSON.stringify({
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Done' } }
      }),
      JSON.stringify({ type: 'result', result: 'Done.', is_error: false })
    ].join('\n')

    const parsed = parseChatSegments(log)
    expect(parsed.finished).toBe(true)
    // The result text is the only segment — no stray partials after finish.
    expect(parsed.segments).toEqual([{ kind: 'text', text: 'Done.' }])
  })
})

describe('stripReportBlocks', () => {
  it('removes the nous-report block but keeps the surrounding prose', () => {
    const text = [
      'All tests pass now.',
      '',
      '```nous-report',
      'verdict: DONE',
      'score: 9',
      '```'
    ].join('\n')
    expect(stripReportBlocks(text)).toBe('All tests pass now.')
  })

  it('removes an unterminated trailing block while it streams', () => {
    const text = 'Done with the fix.\n\n```nous-report\nverdict: DO'
    expect(stripReportBlocks(text)).toBe('Done with the fix.')
  })

  it('returns an empty string when the text is only the report block', () => {
    const text = '```nous-report\nverdict: DONE\n```'
    expect(stripReportBlocks(text)).toBe('')
  })

  it('leaves ordinary code blocks alone', () => {
    const text = 'Here is the fix:\n\n```ts\nconst x = 1\n```'
    expect(stripReportBlocks(text)).toBe(text)
  })
})
