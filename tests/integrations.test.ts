import { describe, it, expect, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp/nous-test-integrations') },
  shell: { openExternal: vi.fn() }
}))

vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(false),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn()
}))

const { normalizeAsanaTask, asanaOAuthConfig, ASANA_OAUTH_PORT } =
  await import('../src/main/integrations/asana')
const { buildAuthorizeUrl, redirectUri } = await import('../src/main/integrations/oauth')
const { normalizeGitHubIssue } = await import('../src/main/integrations/github')
const { normalizeTrelloCard, buildTrelloAuthorizeUrl, TRELLO_PORT } =
  await import('../src/main/integrations/trello')
const { normalizeJiraIssue, adfToText } = await import('../src/main/integrations/jira')

describe('normalizeAsanaTask', () => {
  it('maps the full Asana shape to an ExternalTask', () => {
    const task = normalizeAsanaTask({
      gid: '99',
      name: '  Ship the thing  ',
      notes: 'Some context.\n',
      due_on: '2026-07-01',
      permalink_url: 'https://app.asana.com/0/1/99',
      memberships: [{ project: { name: 'Roadmap' }, section: { name: 'Doing' } }]
    })
    expect(task).toEqual({
      id: '99',
      provider: 'asana',
      kind: 'task',
      key: null,
      title: 'Ship the thing',
      notes: 'Some context.',
      url: 'https://app.asana.com/0/1/99',
      project: 'Roadmap',
      section: 'Doing',
      dueOn: '2026-07-01'
    })
  })

  it('tolerates missing optional fields', () => {
    const task = normalizeAsanaTask({ gid: '1' })
    expect(task.title).toBe('Untitled task')
    expect(task.notes).toBeNull()
    expect(task.project).toBeNull()
    expect(task.dueOn).toBeNull()
  })

  it('prefers the first membership that names a project', () => {
    const task = normalizeAsanaTask({
      gid: '2',
      name: 'x',
      memberships: [
        { project: null, section: null },
        { project: { name: 'Real' }, section: null }
      ]
    })
    expect(task.project).toBe('Real')
  })
})

describe('normalizeGitHubIssue', () => {
  it('maps an assigned issue with its repo and #number key', () => {
    const task = normalizeGitHubIssue({
      id: 777,
      number: 42,
      title: 'Fix the flaky test',
      body: 'It fails on CI.',
      html_url: 'https://github.com/alex/nous/issues/42',
      repository: { full_name: 'alex/nous' }
    })
    expect(task.provider).toBe('github')
    expect(task.kind).toBe('issue')
    expect(task.key).toBe('#42')
    expect(task.project).toBe('alex/nous')
    expect(task.url).toBe('https://github.com/alex/nous/issues/42')
    expect(task.notes).toBe('It fails on CI.')
    expect(task.dueOn).toBeNull()
  })
})

describe('normalizeTrelloCard', () => {
  it('maps a card with its board name and a date-only due', () => {
    const task = normalizeTrelloCard(
      {
        id: 'c1',
        name: 'Design the empty state',
        desc: 'See attached mock.',
        due: '2026-06-20T12:00:00.000Z',
        url: 'https://trello.com/c/abc',
        idBoard: 'b1'
      },
      { b1: 'Launch board' }
    )
    expect(task.provider).toBe('trello')
    expect(task.kind).toBe('card')
    expect(task.key).toBeNull()
    expect(task.project).toBe('Launch board')
    expect(task.dueOn).toBe('2026-06-20')
  })

  it('authorize URL asks for a never-expiring read token on the loopback', () => {
    const url = new URL(buildTrelloAuthorizeUrl('test-key'))
    expect(url.searchParams.get('key')).toBe('test-key')
    expect(url.searchParams.get('response_type')).toBe('token')
    expect(url.searchParams.get('scope')).toBe('read')
    expect(url.searchParams.get('return_url')).toBe(
      `http://localhost:${TRELLO_PORT}/oauth/callback`
    )
  })
})

describe('Jira', () => {
  it('flattens ADF descriptions to plain text', () => {
    const adf = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'First line.' },
            { type: 'hardBreak' },
            { type: 'text', text: 'Second line.' }
          ]
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'New paragraph.' }] }
      ]
    }
    expect(adfToText(adf)).toBe('First line.\nSecond line.\nNew paragraph.')
  })

  it('returns null for empty or non-ADF descriptions', () => {
    expect(adfToText(null)).toBeNull()
    expect(adfToText({ type: 'doc', content: [] })).toBeNull()
  })

  it('maps a JQL search issue with key, browse URL and status section', () => {
    const task = normalizeJiraIssue(
      {
        id: '10001',
        key: 'WEB-12',
        fields: {
          summary: 'Login loops forever',
          description: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Repro: …' }] }]
          },
          duedate: '2026-06-30',
          project: { name: 'Webapp' },
          status: { name: 'In Progress' }
        }
      },
      'https://team.atlassian.net'
    )
    expect(task.kind).toBe('issue')
    expect(task.key).toBe('WEB-12')
    expect(task.url).toBe('https://team.atlassian.net/browse/WEB-12')
    expect(task.project).toBe('Webapp')
    expect(task.section).toBe('In Progress')
    expect(task.notes).toBe('Repro: …')
  })
})

describe('OAuth authorize URL', () => {
  it('carries PKCE + state + the registered loopback redirect', () => {
    const url = new URL(
      buildAuthorizeUrl(asanaOAuthConfig(), { state: 'st4te', codeChallenge: 'ch4llenge' })
    )
    expect(url.origin + url.pathname).toBe('https://app.asana.com/-/oauth_authorize')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('state')).toBe('st4te')
    expect(url.searchParams.get('code_challenge')).toBe('ch4llenge')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('redirect_uri')).toBe(redirectUri(ASANA_OAUTH_PORT))
    expect(url.searchParams.get('client_id')).toBeTruthy()
  })
})
