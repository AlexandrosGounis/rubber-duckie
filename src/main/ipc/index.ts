import { registerClaudeIpc } from './claude'
import { registerOnboardingIpc } from './onboarding'
import { registerTaskIpc } from './tasks'
import { registerComputerIpc } from './computer'
import { registerIntegrationIpc } from './integrations'
import { registerLogIpc } from './logs'
import { registerChatIpc } from './chat'
import { registerMiscIpc } from './misc'

export function registerIpc(): void {
  registerClaudeIpc()
  registerOnboardingIpc()
  registerTaskIpc()
  registerComputerIpc()
  registerIntegrationIpc()
  registerLogIpc()
  registerChatIpc()
  registerMiscIpc()
}
