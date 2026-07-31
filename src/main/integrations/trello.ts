import { createServer, type Server } from 'http'
import { shell } from 'electron'
import type { ExternalTask, IntegrationAccount } from '../../shared/integrations'
import { getTokens, setTokens, type StoredTokens } from './store'

// Trello's `response_type=token` flow returns the member token in the URL
// **fragment**, which never reaches the server — so the callback first serves
// a relay page that re-sends the fragment as a query parameter. Needs only a
// public API key (TRELLO_API_KEY, mock fallback): no secret, no token exchange.

const TRELLO_API = 'https://api.trello.com/1'
const CALLBACK_PATH = '/oauth/callback'
export const TRELLO_PORT = 51703
const FLOW_TIMEOUT_MS = 5 * 60_000

function trelloApiKey(): string {
  return process.env.TRELLO_API_KEY || 'mock-trello-api-key'
}

const RELAY_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Connecting…</title></head>
<body><script>
  var h = new URLSearchParams(location.hash.slice(1));
  location.replace('${CALLBACK_PATH}?token=' + encodeURIComponent(h.get('token') || ''));
</script></body></html>`

const SUCCESS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Connected</title>
<style>body{font-family:-apple-system,system-ui,sans-serif;background:#1c1c1e;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}.card{text-align:center}p{color:#999}</style>
</head><body><div class="card"><div style="font-size:42px">✓</div><h2>Connected</h2>
<p>You can close this tab and return to the app.</p></div></body></html>`

export function buildTrelloAuthorizeUrl(apiKey: string): string {
  const url = new URL('https://trello.com/1/authorize')
  url.searchParams.set('key', apiKey)
  url.searchParams.set('name', 'Rubber Duckie')
  url.searchParams.set('scope', 'read')
  url.searchParams.set('expiration', 'never')
  url.searchParams.set('response_type', 'token')
  url.searchParams.set('return_url', `http://localhost:${TRELLO_PORT}${CALLBACK_PATH}`)
  return url.toString()
}

function listenForToken(apiKey: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let settled = false
    let server: Server | null = null
    let timeout: ReturnType<typeof setTimeout> | null = null

    const finish = (err: Error | null, token?: string): void => {
      if (settled) return
      settled = true
      if (timeout) clearTimeout(timeout)
      setTimeout(() => server?.close(), 1000)
      if (err) reject(err)
      else resolve(token!)
    }

    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', `http://localhost:${TRELLO_PORT}`)
      if (url.pathname !== CALLBACK_PATH) {
        res.writeHead(404).end()
        return
      }
      if (!url.searchParams.has('token')) {
        // First hop: token is still in the fragment — relay it into a query.
        res.writeHead(200, { 'Content-Type': 'text/html' }).end(RELAY_HTML)
        return
      }
      const token = url.searchParams.get('token') ?? ''
      if (!token) {
        res.writeHead(200, { 'Content-Type': 'text/html' }).end('You can close this tab.')
        finish(new Error('Authorization was denied.'))
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/html' }).end(SUCCESS_HTML)
      finish(null, token)
    })

    server.on('error', (err: NodeJS.ErrnoException) => {
      finish(
        new Error(
          err.code === 'EADDRINUSE'
            ? `Port ${TRELLO_PORT} is in use — close the conflicting app and retry.`
            : `Could not start OAuth listener: ${err.message}`
        )
      )
    })

    server.listen(TRELLO_PORT, '127.0.0.1', () => {
      shell.openExternal(buildTrelloAuthorizeUrl(apiKey))
    })

    timeout = setTimeout(
      () => finish(new Error('Timed out waiting for authorization in the browser.')),
      FLOW_TIMEOUT_MS
    )
  })
}

async function trelloGet<T>(path: string, token: string): Promise<T> {
  const sep = path.includes('?') ? '&' : '?'
  const res = await fetch(`${TRELLO_API}${path}${sep}key=${trelloApiKey()}&token=${token}`, {
    headers: { Accept: 'application/json' }
  })
  if (res.status === 401) throw new Error('Trello session expired — reconnect in Settings.')
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Trello API error (${res.status}): ${text.slice(0, 200)}`)
  }
  return (await res.json()) as T
}

export async function connectTrello(): Promise<StoredTokens> {
  const token = await listenForToken(trelloApiKey())
  const me = await trelloGet<{ id: string; fullName?: string; username?: string }>(
    '/members/me?fields=fullName,username',
    token
  ).catch(() => null)
  const account: IntegrationAccount | null = me
    ? { id: me.id, name: me.fullName ?? me.username ?? null, email: null }
    : null
  const tokens: StoredTokens = {
    accessToken: token,
    refreshToken: null,
    expiresAt: null,
    account,
    tokenType: 'bearer'
  }
  setTokens('trello', tokens)
  return tokens
}

/** Raw card shape. Exported for tests. */
export interface TrelloCardRaw {
  id: string
  name?: string
  desc?: string
  due?: string | null
  url?: string
  idBoard?: string
}

const NOTES_CAP = 4000

export function normalizeTrelloCard(
  raw: TrelloCardRaw,
  boardNames: Record<string, string>
): ExternalTask {
  const notes = (raw.desc ?? '').trim()
  return {
    id: raw.id,
    provider: 'trello',
    kind: 'card',
    key: null,
    title: raw.name?.trim() || 'Untitled card',
    notes: notes ? notes.slice(0, NOTES_CAP) : null,
    url: raw.url ?? null,
    project: (raw.idBoard && boardNames[raw.idBoard]) || null,
    section: null,
    dueOn: raw.due ? raw.due.slice(0, 10) : null
  }
}

/** Open cards assigned to the user, labelled with their board names. */
export async function fetchTrelloCards(): Promise<ExternalTask[]> {
  const stored = getTokens('trello')
  if (!stored) throw new Error('Trello is not connected.')
  const [cards, boards] = await Promise.all([
    trelloGet<TrelloCardRaw[]>(
      '/members/me/cards?filter=open&fields=name,desc,due,url,idBoard',
      stored.accessToken
    ),
    trelloGet<Array<{ id: string; name: string }>>(
      '/members/me/boards?filter=open&fields=name',
      stored.accessToken
    ).catch(() => [] as Array<{ id: string; name: string }>)
  ])
  const boardNames: Record<string, string> = {}
  for (const b of boards) boardNames[b.id] = b.name
  return cards.map((c) => normalizeTrelloCard(c, boardNames))
}
