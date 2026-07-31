import { describe, it, expect } from 'vitest'
import { composeTaskPrompt, WORKFLOW_STEPS } from '../src/shared/task-compose'
import { taskContextBlock, type ExternalTask } from '../src/shared/integrations'

const task: ExternalTask = {
  id: '12345',
  provider: 'asana',
  kind: 'task',
  key: null,
  title: 'Fix login redirect loop',
  notes: 'Users get stuck bouncing between /login and /home.',
  url: 'https://app.asana.com/0/1/12345',
  project: 'Webapp',
  section: 'In Progress',
  dueOn: '2026-06-20'
}

describe('taskContextBlock', () => {
  it('includes title, project, section, due date, link and notes', () => {
    const block = taskContextBlock(task)
    expect(block).toContain('Asana task')
    expect(block).toContain('Title: Fix login redirect loop')
    expect(block).toContain('Project: Webapp › In Progress')
    expect(block).toContain('Due: 2026-06-20')
    expect(block).toContain('Link: https://app.asana.com/0/1/12345')
    expect(block).toContain('Users get stuck bouncing')
  })

  it('names the kind and includes the reference for issue trackers', () => {
    const block = taskContextBlock({
      ...task,
      provider: 'github',
      kind: 'issue',
      key: '#42'
    })
    expect(block).toContain('GitHub issue')
    expect(block).toContain('Reference: #42')
  })

  it('omits empty fields', () => {
    const bare = taskContextBlock({
      ...task,
      notes: null,
      url: null,
      project: null,
      section: null,
      dueOn: null
    })
    expect(bare).not.toContain('Project:')
    expect(bare).not.toContain('Due:')
    expect(bare).not.toContain('Link:')
    expect(bare).not.toContain('Task description')
  })
})

describe('composeTaskPrompt', () => {
  it('passes plain instructions through when nothing is linked', () => {
    const prompt = composeTaskPrompt({ task: null, instructions: 'Run the tests.', stepIds: [] })
    expect(prompt).toBe('Run the tests.')
  })

  it('leads with the task context, then labelled extra instructions', () => {
    const prompt = composeTaskPrompt({
      task,
      instructions: 'Start by reproducing it locally.',
      stepIds: []
    })
    expect(prompt.startsWith('You are working on this Asana task:')).toBe(true)
    expect(prompt).toContain('Additional instructions:\nStart by reproducing it locally.')
  })

  it('appends only the selected workflow steps, numbered', () => {
    const prompt = composeTaskPrompt({
      task,
      instructions: '',
      stepIds: ['branch', 'pr']
    })
    expect(prompt).toContain('Developer workflow')
    expect(prompt).toContain('1. Before changing anything, create a new git branch')
    expect(prompt).toContain('2. When done, push the branch and open a draft pull request')
    expect(prompt).not.toContain('status comment')
  })

  it('every workflow step id is unique', () => {
    const ids = WORKFLOW_STEPS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
