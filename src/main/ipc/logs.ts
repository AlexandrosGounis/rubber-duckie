import { ipcMain, shell } from 'electron'
import { existsSync, readFileSync, statSync } from 'fs'
import { scheduler } from '../app/runtime'
import { parseStreamLog } from '../../shared/stream-log'

export function registerLogIpc(): void {
  ipcMain.handle(
    'read-run-log',
    async (_event, params: { agentId: string; scheduledFor: number; maxBytes?: number }) => {
      const logPath = scheduler().logPathFor(params.agentId, params.scheduledFor)
      if (!existsSync(logPath)) {
        return {
          exists: false,
          finished: false,
          finalText: null,
          transcript: '',
          size: 0,
          truncated: false,
          path: logPath
        }
      }
      // The terminal `result` event lives at the end of the NDJSON log, so a
      // tail read always preserves the final report.
      const maxBytes = params.maxBytes ?? 512_000
      try {
        const stat = statSync(logPath)
        const size = stat.size
        const buf = readFileSync(logPath)
        const truncated = size > maxBytes
        const slice = truncated ? buf.subarray(size - maxBytes) : buf
        const parsed = parseStreamLog(slice.toString('utf-8'))
        const TRANSCRIPT_CAP = 40_000
        const transcript =
          parsed.transcript.length > TRANSCRIPT_CAP
            ? '…\n\n' + parsed.transcript.slice(-TRANSCRIPT_CAP)
            : parsed.transcript
        return {
          exists: true,
          finished: parsed.finished,
          finalText: parsed.finalText,
          transcript,
          size,
          truncated,
          path: logPath
        }
      } catch (err) {
        return {
          exists: false,
          finished: false,
          finalText: null,
          transcript: '',
          size: 0,
          truncated: false,
          error: err instanceof Error ? err.message : 'read failed',
          path: logPath
        }
      }
    }
  )

  ipcMain.handle(
    'open-run-log',
    async (_event, params: { agentId: string; scheduledFor: number }) => {
      const logPath = scheduler().logPathFor(params.agentId, params.scheduledFor)
      if (!existsSync(logPath)) return { success: false, error: 'log not found' }
      const result = await shell.openPath(logPath)
      return result === '' ? { success: true } : { success: false, error: result }
    }
  )

  // Missing sidecar = run wasn't in a git repo or git capture failed — both
  // surface as exists:false.
  ipcMain.handle(
    'read-run-diff',
    async (_event, params: { agentId: string; scheduledFor: number }) => {
      const base = scheduler().logPathFor(params.agentId, params.scheduledFor)
      const statPath = `${base}.diff-stat`
      if (!existsSync(statPath)) {
        return { exists: false, stat: '', hasChanges: false }
      }
      try {
        const stat = readFileSync(statPath, 'utf-8')
        return { exists: true, stat, hasChanges: stat.trim().length > 0 }
      } catch (err) {
        return {
          exists: false,
          stat: '',
          hasChanges: false,
          error: err instanceof Error ? err.message : 'read failed'
        }
      }
    }
  )
}
