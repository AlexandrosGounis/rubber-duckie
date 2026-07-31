import { createServer, type Server } from 'http'
import { randomBytes, createHash } from 'crypto'
import { shell } from 'electron'
import {
  CALLBACK_PATH,
  base64url,
  buildAuthorizeUrl,
  exchangeToken,
  redirectUri,
  type OAuthProviderConfig,
  type OAuthTokenResult
} from './protocol'

// OAuth 2.0 authorization-code flow with PKCE over a localhost loopback
// redirect — the standard desktop-app pattern (RFC 8252). One-shot HTTP
// server on a fixed port catches the redirect; the PKCE verifier stands in
// for a client secret.

const FLOW_TIMEOUT_MS = 5 * 60_000

const SUCCESS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>Connected</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; background: #1c1c1e; color: #fff;
         display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
  .card { text-align: center; }
  .check { font-size: 42px; }
  p { color: #999; }
</style></head>
<body><div class="card"><div class="check">✓</div><h2>Connected</h2>
<p>You can close this tab and return to the app.</p></div></body></html>`

/**
 * Run the full interactive flow. Resolves with tokens once the user
 * authorizes in the browser; rejects on denial, state mismatch, timeout,
 * or if the loopback port is taken.
 */
export function runPkceFlow(cfg: OAuthProviderConfig): Promise<OAuthTokenResult> {
  const verifier = base64url(randomBytes(48))
  const challenge = base64url(createHash('sha256').update(verifier).digest())
  const state = base64url(randomBytes(16))

  return new Promise<OAuthTokenResult>((resolve, reject) => {
    let settled = false
    let server: Server | null = null
    let timeout: ReturnType<typeof setTimeout> | null = null

    const finish = (err: Error | null, tokens?: OAuthTokenResult): void => {
      if (settled) return
      settled = true
      if (timeout) clearTimeout(timeout)
      // Give the success page a beat to flush before closing the server.
      setTimeout(() => server?.close(), 1000)
      if (err) reject(err)
      else resolve(tokens!)
    }

    server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', `http://localhost:${cfg.port}`)
      if (url.pathname !== CALLBACK_PATH) {
        res.writeHead(404).end()
        return
      }

      const error = url.searchParams.get('error')
      const code = url.searchParams.get('code')
      const gotState = url.searchParams.get('state')

      if (error) {
        res.writeHead(200, { 'Content-Type': 'text/html' }).end('You can close this tab.')
        finish(
          new Error(
            error === 'access_denied' ? 'Authorization was denied.' : `OAuth error: ${error}`
          )
        )
        return
      }
      if (!code || gotState !== state) {
        res.writeHead(400, { 'Content-Type': 'text/html' }).end('Invalid OAuth callback.')
        finish(new Error('OAuth callback was missing a code or had a bad state.'))
        return
      }

      res.writeHead(200, { 'Content-Type': 'text/html' }).end(SUCCESS_HTML)

      exchangeToken(cfg, {
        grant_type: 'authorization_code',
        client_id: cfg.clientId,
        redirect_uri: redirectUri(cfg.port),
        code,
        code_verifier: verifier
      })
        .then((tokens) => finish(null, tokens))
        .catch((err) => finish(err instanceof Error ? err : new Error(String(err))))
    })

    server.on('error', (err: NodeJS.ErrnoException) => {
      finish(
        new Error(
          err.code === 'EADDRINUSE'
            ? `Port ${cfg.port} is in use — close the conflicting app and retry.`
            : `Could not start OAuth listener: ${err.message}`
        )
      )
    })

    server.listen(cfg.port, '127.0.0.1', () => {
      shell.openExternal(buildAuthorizeUrl(cfg, { state, codeChallenge: challenge }))
    })

    timeout = setTimeout(
      () => finish(new Error('Timed out waiting for authorization in the browser.')),
      FLOW_TIMEOUT_MS
    )
  })
}
