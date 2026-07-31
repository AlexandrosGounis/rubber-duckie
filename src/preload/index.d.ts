import { ElectronAPI } from '@electron-toolkit/preload'
import type { MonitoringAgent } from '../shared/agent-types'
import type { ChatSegment } from '../shared/stream-log'
import type { ExternalTask, IntegrationId, IntegrationInfo } from '../shared/integrations'
import type { AutomationRule } from '../shared/automations'
import type {
  ClaudeStatus,
  ClaudePingResult,
  ClaudeLoginEvent,
  ClaudeInstallEvent
} from '../shared/claude'
import type { ComputerEvent } from '../shared/computer'
import type { PermissionsStatus } from '../shared/permissions'

interface NousConfig {
  onboardingComplete?: boolean
  defaultCwd?: string
  homeDir?: string
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      // Config / onboarding
      getConfig: () => Promise<NousConfig>
      setOnboardingComplete: () => Promise<{ success: boolean }>
      setDefaultCwd: (cwd: string) => Promise<{ success: boolean }>
      permissionsStatus: () => Promise<PermissionsStatus>
      promptAccessibility: () => Promise<PermissionsStatus>
      openPrivacySettings: (
        pane?: 'accessibility' | 'input-monitoring' | 'screen-recording'
      ) => Promise<{ success: boolean }>
      getOnboardingGlass: () => Promise<boolean>
      onboardingFinished: () => Promise<{ success: boolean }>

      // Claude CLI status / auth
      getClaudeStatus: () => Promise<ClaudeStatus>
      pingClaude: () => Promise<ClaudePingResult>
      startClaudeLogin: () => Promise<{ started: boolean }>
      submitClaudeLoginCode: (code: string) => Promise<{ success: boolean }>
      cancelClaudeLogin: () => Promise<{ success: boolean }>
      logoutClaude: () => Promise<{ success: boolean; error: string | null }>
      onClaudeLoginEvent: (callback: (event: ClaudeLoginEvent) => void) => () => void
      installClaudeStart: () => Promise<{ started: boolean }>
      installClaudeCancel: () => Promise<{ success: boolean }>
      onClaudeInstallEvent: (callback: (event: ClaudeInstallEvent) => void) => () => void

      // File pickers
      pickFolder: () => Promise<{ canceled: boolean; path: string | null }>
      dirInfo: (params: { path: string }) => Promise<{ exists: boolean; suggestions: string[] }>

      // Tasks (still named "agent" in the API surface to avoid renderer churn)
      getAgents: () => Promise<MonitoringAgent[]>
      pauseAgent: (id: string) => Promise<{ success: boolean }>
      resumeAgent: (id: string) => Promise<{ success: boolean }>
      deleteAgent: (id: string) => Promise<{ success: boolean }>
      updateAgent: (id: string, patch: Partial<MonitoringAgent>) => Promise<{ success: boolean }>
      runAgentNow: (
        id: string,
        scheduledFor?: number
      ) => Promise<{ success: boolean; error?: string }>
      skipAgent: (id: string, scheduledFor: number) => Promise<{ success: boolean }>
      continueRun: (params: {
        agentId: string
        scheduledFor: number
        prompt: string
      }) => Promise<{ success: boolean }>
      onAgentsUpdated: (callback: (agents: MonitoringAgent[]) => void) => () => void
      deleteAllAgents: () => Promise<{ success: boolean; deleted: number }>

      createAgent: (params: {
        title: string
        prompt: string
        cwd: string
        scheduledTime: number
        scheduleDays: number[]
        oneShot: boolean
        model?: string | null
        effort?: string | null
      }) => Promise<{ success: boolean; agentId?: string; agent?: MonitoringAgent; error?: string }>

      openUrl: (url: string) => Promise<{ success: boolean }>

      // Integrations
      listIntegrations: () => Promise<IntegrationInfo[]>
      connectIntegration: (
        id: IntegrationId,
        params?: Record<string, string>
      ) => Promise<{ success: boolean; integration?: IntegrationInfo; error?: string }>
      disconnectIntegration: (
        id: IntegrationId
      ) => Promise<{ success: boolean; integration?: IntegrationInfo; error?: string }>
      fetchIntegrationTasks: (
        id?: IntegrationId
      ) => Promise<{ success: boolean; tasks: ExternalTask[]; error?: string }>
      onIntegrationsUpdated: (callback: (integrations: IntegrationInfo[]) => void) => () => void
      onIntegrationDeviceCode: (
        callback: (info: { id: IntegrationId; userCode: string; verificationUri: string }) => void
      ) => () => void

      // Autopilot automations
      listAutomations: () => Promise<AutomationRule[]>
      createAutomation: (
        input: Pick<
          AutomationRule,
          'provider' | 'projectFilter' | 'cwd' | 'instructions' | 'workflowStepIds' | 'timing'
        >
      ) => Promise<{ success: boolean; rule?: AutomationRule }>
      updateAutomation: (
        id: string,
        patch: Partial<AutomationRule>
      ) => Promise<{ success: boolean }>
      deleteAutomation: (id: string) => Promise<{ success: boolean }>
      onAutomationsUpdated: (callback: (rules: AutomationRule[]) => void) => () => void

      // Attachments
      getPathForFile: (file: File) => string
      saveAttachment: (params: {
        data: ArrayBuffer
        name: string
      }) => Promise<{ success: boolean; path?: string; error?: string }>

      // Session chat
      readSessionChat: (params: { agentId: string }) => Promise<{
        exists: boolean
        sessionId: string | null
        running: boolean
        turns: Array<{
          scheduledFor: number
          startedAt: number
          prompt: string
          segments: ChatSegment[]
          running: boolean
          isError: boolean
          error?: string
        }>
      }>
      sendChatMessage: (params: {
        agentId: string
        prompt: string
      }) => Promise<{ success: boolean; error?: string }>
      openSessionTerminal: (params: {
        agentId: string
      }) => Promise<{ success: boolean; error?: string }>

      // Run logs
      readRunLog: (params: {
        agentId: string
        scheduledFor: number
        maxBytes?: number
      }) => Promise<{
        exists: boolean
        finished: boolean
        finalText: string | null
        transcript: string
        size: number
        truncated: boolean
        error?: string
        path?: string
      }>
      openRunLog: (params: {
        agentId: string
        scheduledFor: number
      }) => Promise<{ success: boolean; error?: string }>
      readRunDiff: (params: { agentId: string; scheduledFor: number }) => Promise<{
        exists: boolean
        stat: string
        hasChanges: boolean
        error?: string
      }>

      // Computer use (experimental)
      computerUseStatus: () => Promise<{
        available: boolean
        hasAccessibility: boolean
        running: boolean
      }>
      computerUseStart: (
        task: string,
        files?: string[]
      ) => Promise<{ started: boolean; error?: string }>
      computerUseStop: () => Promise<{ success: boolean }>
      computerUseAnswer: (answer: string) => Promise<{ success: boolean }>
      onComputerUseEvent: (callback: (event: ComputerEvent) => void) => () => void
      computerHudFocus: (focus: boolean) => void
      computerHudResize: (height: number, contentWidth?: number) => void
      computerPrewarm: () => void
      buddyHide: () => void
      computerResume: () => void
      computerCopyLog: () => Promise<{ success: boolean }>
    }
  }
}
