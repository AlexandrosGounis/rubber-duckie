import { ChevronDown, ChevronUp } from 'lucide-react'

export function StepCaret({ open }: { open: boolean }): React.JSX.Element {
  const Icon = open ? ChevronUp : ChevronDown
  return <Icon className="detail-step-caret" size={18} strokeWidth={2.5} aria-hidden />
}
