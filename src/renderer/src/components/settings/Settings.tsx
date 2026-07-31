import { useState } from 'react'
import { motion } from 'framer-motion'
import { XIcon, IntegrationsFilledIcon, ThunderIcon } from '../../assets/icons/AppIcons'
import { UserIcon } from '../../assets/icons/BrandIcons'
import { GlassDiv } from '../ui/GlassDiv'
import { AccountPane } from './AccountPane'
import { IntegrationsPane } from './IntegrationsPane'
import { AutopilotPane } from './AutopilotPane'
import './settings.css'

interface SettingsProps {
  onClose: () => void
  agentCount?: number
}

type SettingsPane = 'account' | 'integrations' | 'autopilot'

const NAV_ITEMS: Array<{ id: SettingsPane; label: string; icon: React.JSX.Element }> = [
  { id: 'account', label: 'Account', icon: <UserIcon size={16} /> },
  { id: 'integrations', label: 'Integrations', icon: <IntegrationsFilledIcon size={16} /> },
  { id: 'autopilot', label: 'Autopilot', icon: <ThunderIcon size={16} color="currentColor" /> }
]

export function Settings({ onClose, agentCount = 0 }: SettingsProps): React.JSX.Element {
  const [pane, setPane] = useState<SettingsPane>('account')

  return (
    <motion.div
      className="settings-card"
      onClick={(e) => e.stopPropagation()}
      initial={{ opacity: 0, y: -30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -30 }}
      transition={{ duration: 0.35, ease: [0.34, 1.2, 0.64, 1] }}
    >
      <aside className="settings-sidebar">
        <div className="settings-sidebar-title">Settings</div>
        <nav className="settings-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`settings-nav-item${pane === item.id ? ' active' : ''}`}
              onClick={() => setPane(item.id)}
            >
              <span className="settings-nav-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <div className="settings-content">
        <h2 className="settings-content-title">{NAV_ITEMS.find((i) => i.id === pane)?.label}</h2>
        <GlassDiv className="settings-close" role="button" tabIndex={0} onClick={onClose}>
          <XIcon size={18} />
        </GlassDiv>

        <div className="settings-content-body">
          {pane === 'account' ? (
            <AccountPane agentCount={agentCount} />
          ) : pane === 'integrations' ? (
            <IntegrationsPane />
          ) : (
            <AutopilotPane />
          )}
        </div>
      </div>
    </motion.div>
  )
}
