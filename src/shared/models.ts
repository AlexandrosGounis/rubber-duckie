export interface CatalogOption {
  value: string
  label: string
}

export const CLAUDE_MODELS: CatalogOption[] = [
  { value: 'fable', label: 'Fable 5' },
  { value: 'opus', label: 'Opus 4.8' },
  { value: 'sonnet', label: 'Sonnet 4.6' },
  { value: 'haiku', label: 'Haiku 4.5' }
]

export const EFFORT_LEVELS: CatalogOption[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'xHigh' },
  { value: 'max', label: 'Max' }
]

export function modelLabel(value: string | null | undefined): string {
  if (!value) return 'Default model'
  return CLAUDE_MODELS.find((m) => m.value === value)?.label ?? value
}

export function effortLabel(value: string | null | undefined): string | null {
  if (!value) return null
  return EFFORT_LEVELS.find((e) => e.value === value)?.label ?? value
}

export function formatModelEffort(
  model: string | null | undefined,
  effort: string | null | undefined
): string {
  const effortPart = effortLabel(effort)
  return effortPart ? `${modelLabel(model)} · ${effortPart}` : modelLabel(model)
}
