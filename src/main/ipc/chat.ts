import { ipcMain } from 'electron'
import { existsSync, readFileSync, statSync } from 'fs'
import { scheduler } from '../app/runtime'
import { openSessionInTerminal } from '../claude/terminal'
import { parseChatSegments, type ParsedChatTurn } from '../../shared/stream-log'

// Finished log files never change, so parses are cached by (mtime, size);
// capped so pruned runs can't grow the cache without bound.
const chatTurnCache = new Map<string, { mtimeMs: number; size: number; turn: ParsedChatTurn }>()
const CHAT_CACHE_MAX = 256

function parseChatTurnCached(logPath: string): ParsedChatTurn | null {
  if (!existsSync(logPath)) return null
  try {
    const stat = statSync(logPath)
    const cached = chatTurnCache.get(logPath)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.turn
    }
    const MAX_BYTES = 512_000
    const buf = readFileSync(logPath)
    const slice = stat.size > MAX_BYTES ? buf.subarray(stat.size - MAX_BYTES) : buf
    const turn = parseChatSegments(slice.toString('utf-8'))
    chatTurnCache.set(logPath, { mtimeMs: stat.mtimeMs, size: stat.size, turn })
    for (const key of chatTurnCache.keys()) {
      if (chatTurnCache.size <= CHAT_CACHE_MAX) break
      chatTurnCache.delete(key)
    }
    return turn
  } catch {
    return null
  }
}

export function registerChatIpc(): void {
  ipcMain.handle('read-session-chat', async (_event, params: { agentId: string }) => {
    const agent = scheduler().getAgent(params.agentId)
    if (!agent) return { exists: false, sessionId: null, running: false, turns: [] }

    const ordered = [...agent.executionLog].sort((a, b) => a.startedAt - b.startedAt)
    const turns = ordered.map((log) => {
      const parsed = parseChatTurnCached(
        log.logPath ?? scheduler().logPathFor(agent.id, log.scheduledFor)
      )
      const running = log.finishedAt == null && !log.error
      return {
        scheduledFor: log.scheduledFor,
        startedAt: log.startedAt,
        prompt: log.prompt ?? log.enhancedPrompt ?? agent.prompt,
        segments: parsed?.segments ?? [],
        running,
        isError: (parsed?.isError ?? false) || !!log.error,
        error: log.error
      }
    })
    return {
      exists: true,
      sessionId: agent.sessionId ?? null,
      running: turns.some((t) => t.running),
      turns
    }
  })

  ipcMain.handle('send-chat-message', (_event, params: { agentId: string; prompt: string }) =>
    scheduler().continueSession(params.agentId, params.prompt)
  )

  ipcMain.handle('open-session-terminal', (_event, params: { agentId: string }) => {
    const agent = scheduler().getAgent(params.agentId)
    if (!agent) return { success: false, error: 'Task not found' }
    if (!agent.sessionId) {
      return { success: false, error: 'No session yet — run the task first' }
    }
    return openSessionInTerminal({ cwd: agent.cwd, sessionId: agent.sessionId })
  })
}
