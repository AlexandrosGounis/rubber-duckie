import { useState, useEffect } from 'react'
import type { AutomationTiming } from '../../../../shared/automations'
import type { IntegrationId, IntegrationInfo } from '../../../../shared/integrations'

interface NewRuleFormState {
  provider: IntegrationId
  setProvider: React.Dispatch<React.SetStateAction<IntegrationId>>
  projectFilter: string
  setProjectFilter: React.Dispatch<React.SetStateAction<string>>
  cwd: string
  setCwd: React.Dispatch<React.SetStateAction<string>>
  instructions: string
  setInstructions: React.Dispatch<React.SetStateAction<string>>
  stepIds: string[]
  timing: AutomationTiming
  setTiming: React.Dispatch<React.SetStateAction<AutomationTiming>>
  saving: boolean
  handlePickFolder: () => Promise<void>
  toggleStep: (id: string) => void
  handleCreate: () => Promise<void>
}

export function useNewRuleForm(
  connected: IntegrationInfo[],
  onCreated: () => void
): NewRuleFormState {
  const [provider, setProvider] = useState<IntegrationId>(connected[0]?.id ?? 'asana')
  const [projectFilter, setProjectFilter] = useState('')
  const [cwd, setCwd] = useState('')
  const [instructions, setInstructions] = useState('')
  const [stepIds, setStepIds] = useState<string[]>(['branch', 'commit'])
  const [timing, setTiming] = useState<AutomationTiming>('immediately')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    window.api
      .getConfig()
      .then((cfg) => {
        if (cfg.defaultCwd) setCwd((prev) => prev || cfg.defaultCwd!)
      })
      .catch(() => {})
  }, [])

  const handlePickFolder = async (): Promise<void> => {
    const result = await window.api.pickFolder()
    if (!result.canceled && result.path) setCwd(result.path)
  }

  const toggleStep = (id: string): void => {
    setStepIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const handleCreate = async (): Promise<void> => {
    setSaving(true)
    try {
      await window.api.createAutomation({
        provider,
        projectFilter: projectFilter.trim(),
        cwd: cwd.trim(),
        instructions: instructions.trim(),
        workflowStepIds: stepIds,
        timing
      })
      onCreated()
    } finally {
      setSaving(false)
    }
  }

  return {
    provider,
    setProvider,
    projectFilter,
    setProjectFilter,
    cwd,
    setCwd,
    instructions,
    setInstructions,
    stepIds,
    timing,
    setTiming,
    saving,
    handlePickFolder,
    toggleStep,
    handleCreate
  }
}
