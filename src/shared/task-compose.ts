import type { ExternalTask } from './integrations'
import { taskContextBlock } from './integrations'

/**
 * Composition of the final prompt for a created task: linked-issue context
 * first, then the user's own instructions, then any toggled developer
 * workflow steps. Lives in shared/ so tests (and later the main process)
 * can exercise it without a renderer.
 */

export interface WorkflowStep {
  id: string
  label: string
  instruction: string
}

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'branch',
    label: 'Create a branch',
    instruction:
      'Before changing anything, create a new git branch named after the task (e.g. `feat/<kebab-case-task-name>`) and do all work there.'
  },
  {
    id: 'commit',
    label: 'Commit the work',
    instruction: 'Commit your changes with clear, descriptive commit messages referencing the task.'
  },
  {
    id: 'pr',
    label: 'Open a draft PR',
    instruction:
      'When done, push the branch and open a draft pull request with `gh pr create --draft`, including a link to the task in the PR description.'
  },
  {
    id: 'comment',
    label: 'Draft a status comment',
    instruction:
      'End your report with a short status comment (2–4 sentences, plain text) ready to paste back on the issue for the team.'
  },
  {
    id: 'reviewers',
    label: 'Suggest reviewers',
    instruction:
      'Suggest the most relevant reviewers for this change based on git history of the files you touched.'
  }
]

export function composeTaskPrompt(opts: {
  task: ExternalTask | null
  instructions: string
  stepIds: string[]
}): string {
  const parts: string[] = []

  if (opts.task) parts.push(taskContextBlock(opts.task))

  const extra = opts.instructions.trim()
  if (extra) parts.push(opts.task ? `Additional instructions:\n${extra}` : extra)

  const steps = WORKFLOW_STEPS.filter((s) => opts.stepIds.includes(s.id))
  if (steps.length > 0) {
    parts.push(
      'Developer workflow — as part of this task, also:\n' +
        steps.map((s, i) => `${i + 1}. ${s.instruction}`).join('\n')
    )
  }

  return parts.join('\n\n')
}
