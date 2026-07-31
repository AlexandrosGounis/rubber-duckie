import { clipboard, ipcMain } from 'electron'
import { readFileSync } from 'fs'
import {
  runComputerUse,
  stopComputerUse,
  isComputerUseRunning,
  answerComputerUse,
  resumeComputerChat,
  prewarmComputerUse,
  getTraceFilePath
} from '../computer/loop'
import { setHudFocus, resizeHud, hideBuddy } from '../computer/overlay'
import { mac } from '../computer/native'
import { broadcast } from '../app/windows'
import type { ComputerEvent } from '../../shared/computer'

export function registerComputerIpc(): void {
  ipcMain.handle('computer-use-status', () => ({
    available: mac.available(),
    hasAccessibility: mac.available() ? mac.hasAccessibility() : false,
    running: isComputerUseRunning()
  }))

  ipcMain.handle('computer-use-start', (_event, task: string, files?: unknown) => {
    if (typeof task !== 'string' || !task.trim()) {
      return { started: false, error: 'Empty task' }
    }
    if (isComputerUseRunning()) {
      return { started: false, error: 'A run is already in progress' }
    }
    const fileList = Array.isArray(files)
      ? files.filter((f): f is string => typeof f === 'string' && !!f.trim()).slice(0, 20)
      : []
    void runComputerUse(
      task.trim(),
      (event: ComputerEvent) => broadcast('computer-use-event', event),
      fileList
    )
    return { started: true }
  })

  ipcMain.handle('computer-use-stop', () => {
    stopComputerUse()
    return { success: true }
  })

  // Routes to a pending ask_user question when one is open; otherwise queued
  // as a mid-run steering message for Claude's next step.
  ipcMain.handle('computer-use-answer', (_event, answer: string) => {
    answerComputerUse(typeof answer === 'string' ? answer : '')
    return { success: true }
  })

  ipcMain.on('computer-hud-focus', (_event, focus: boolean) => {
    setHudFocus(!!focus)
  })
  ipcMain.on('computer-hud-resize', (_event, height: number, contentWidth?: number) => {
    if (typeof height === 'number' && Number.isFinite(height))
      resizeHud(height, typeof contentWidth === 'number' ? contentWidth : 0)
  })
  ipcMain.on('computer-prewarm', () => {
    prewarmComputerUse()
  })
  ipcMain.on('buddy-hide', () => {
    if (!isComputerUseRunning()) hideBuddy()
  })
  ipcMain.on('computer-resume', () => {
    resumeComputerChat()
  })

  ipcMain.handle('computer-copy-log', () => {
    const path = getTraceFilePath()
    if (!path) return { success: false }
    try {
      clipboard.writeText(readFileSync(path, 'utf8'))
      return { success: true }
    } catch {
      return { success: false }
    }
  })
}
