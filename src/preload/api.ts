import { ipcRenderer, webUtils } from 'electron'

function on(channel: string, callback: (data: unknown) => void): () => void {
  const handler = (_event: unknown, data: unknown): void => callback(data)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

export const api = {
  // Config / onboarding
  getConfig: () => ipcRenderer.invoke('get-config'),
  setOnboardingComplete: () => ipcRenderer.invoke('set-onboarding-complete'),
  setDefaultCwd: (cwd: string) => ipcRenderer.invoke('set-default-cwd', cwd),
  permissionsStatus: () => ipcRenderer.invoke('permissions-status'),
  promptAccessibility: () => ipcRenderer.invoke('permissions-prompt-accessibility'),
  openPrivacySettings: (pane?: string) => ipcRenderer.invoke('open-privacy-settings', pane),
  getOnboardingGlass: () => ipcRenderer.invoke('onboarding-glass'),
  onboardingFinished: () => ipcRenderer.invoke('onboarding-finished'),

  // Claude CLI status / auth / install
  getClaudeStatus: () => ipcRenderer.invoke('claude-status'),
  pingClaude: () => ipcRenderer.invoke('claude-ping'),
  startClaudeLogin: () => ipcRenderer.invoke('claude-login-start'),
  submitClaudeLoginCode: (code: string) => ipcRenderer.invoke('claude-login-code', code),
  cancelClaudeLogin: () => ipcRenderer.invoke('claude-login-cancel'),
  logoutClaude: () => ipcRenderer.invoke('claude-logout'),
  onClaudeLoginEvent: (callback: (event: unknown) => void) => on('claude-login-event', callback),
  installClaudeStart: () => ipcRenderer.invoke('claude-install-start'),
  installClaudeCancel: () => ipcRenderer.invoke('claude-install-cancel'),
  onClaudeInstallEvent: (callback: (event: unknown) => void) =>
    on('claude-install-event', callback),

  // File pickers
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  dirInfo: (params: { path: string }) => ipcRenderer.invoke('dir-info', params),

  // Tasks (named "agent" in the API surface to match existing renderer)
  getAgents: () => ipcRenderer.invoke('get-agents'),
  pauseAgent: (id: string) => ipcRenderer.invoke('pause-agent', id),
  resumeAgent: (id: string) => ipcRenderer.invoke('resume-agent', id),
  deleteAgent: (id: string) => ipcRenderer.invoke('delete-agent', id),
  updateAgent: (id: string, patch: Record<string, unknown>) =>
    ipcRenderer.invoke('update-agent', id, patch),
  runAgentNow: (id: string, scheduledFor?: number) =>
    ipcRenderer.invoke('run-agent-now', id, scheduledFor),
  skipAgent: (id: string, scheduledFor: number) =>
    ipcRenderer.invoke('skip-agent', id, scheduledFor),
  continueRun: (params: { agentId: string; scheduledFor: number; prompt: string }) =>
    ipcRenderer.invoke('continue-run', params),
  onAgentsUpdated: (callback: (agents: unknown[]) => void) =>
    on('agents-updated', (data) => callback(data as unknown[])),
  deleteAllAgents: () => ipcRenderer.invoke('delete-all-agents'),

  createAgent: (params: {
    title: string
    prompt: string
    cwd: string
    scheduledTime: number
    scheduleDays: number[]
    oneShot: boolean
    model?: string | null
    effort?: string | null
  }) => ipcRenderer.invoke('create-agent', params),

  openUrl: (url: string) => ipcRenderer.invoke('open-url', url),

  // Integrations (Asana, GitHub, Jira, Trello)
  listIntegrations: () => ipcRenderer.invoke('integrations-list'),
  connectIntegration: (id: string, params?: Record<string, string>) =>
    ipcRenderer.invoke('integration-connect', id, params),
  disconnectIntegration: (id: string) => ipcRenderer.invoke('integration-disconnect', id),
  fetchIntegrationTasks: (id?: string) => ipcRenderer.invoke('integration-tasks', id),
  onIntegrationsUpdated: (callback: (integrations: unknown[]) => void) =>
    on('integrations-updated', (data) => callback(data as unknown[])),
  onIntegrationDeviceCode: (callback: (info: unknown) => void) =>
    on('integration-device-code', callback),

  // Autopilot automations
  listAutomations: () => ipcRenderer.invoke('automations-list'),
  createAutomation: (input: Record<string, unknown>) =>
    ipcRenderer.invoke('automation-create', input),
  updateAutomation: (id: string, patch: Record<string, unknown>) =>
    ipcRenderer.invoke('automation-update', id, patch),
  deleteAutomation: (id: string) => ipcRenderer.invoke('automation-delete', id),
  onAutomationsUpdated: (callback: (rules: unknown[]) => void) =>
    on('automations-updated', (data) => callback(data as unknown[])),

  // Attachments: files dragged from Finder carry a real path; pasted images
  // don't and get persisted to disk by the main process instead.
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
  saveAttachment: (params: { data: ArrayBuffer; name: string }) =>
    ipcRenderer.invoke('save-attachment', params),

  // Session chat
  readSessionChat: (params: { agentId: string }) => ipcRenderer.invoke('read-session-chat', params),
  sendChatMessage: (params: { agentId: string; prompt: string }) =>
    ipcRenderer.invoke('send-chat-message', params),
  openSessionTerminal: (params: { agentId: string }) =>
    ipcRenderer.invoke('open-session-terminal', params),

  // Run logs
  readRunLog: (params: { agentId: string; scheduledFor: number; maxBytes?: number }) =>
    ipcRenderer.invoke('read-run-log', params),
  openRunLog: (params: { agentId: string; scheduledFor: number }) =>
    ipcRenderer.invoke('open-run-log', params),
  readRunDiff: (params: { agentId: string; scheduledFor: number }) =>
    ipcRenderer.invoke('read-run-diff', params),

  // Computer use: Claude drives the real mouse/keyboard.
  computerUseStatus: () => ipcRenderer.invoke('computer-use-status'),
  computerUseStart: (task: string, files?: string[]) =>
    ipcRenderer.invoke('computer-use-start', task, files),
  computerUseStop: () => ipcRenderer.invoke('computer-use-stop'),
  computerUseAnswer: (answer: string) => ipcRenderer.invoke('computer-use-answer', answer),
  onComputerUseEvent: (callback: (event: unknown) => void) => on('computer-use-event', callback),
  // HUD-internal plumbing (called only from the always-on-top glass buddy page)
  computerHudFocus: (focus: boolean) => ipcRenderer.send('computer-hud-focus', focus),
  computerHudResize: (height: number, contentWidth?: number) =>
    ipcRenderer.send('computer-hud-resize', height, contentWidth),
  computerPrewarm: () => ipcRenderer.send('computer-prewarm'),
  buddyHide: () => ipcRenderer.send('buddy-hide'),
  computerResume: () => ipcRenderer.send('computer-resume'),
  computerCopyLog: () => ipcRenderer.invoke('computer-copy-log')
}
