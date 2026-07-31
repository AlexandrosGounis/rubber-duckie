export interface OAuthProviderConfig {
  authorizeUrl: string
  tokenUrl: string
  clientId: string
  /** Loopback port. Must match the redirect URI registered with the provider. */
  port: number
  /** Space-separated scope string, if the provider wants one. */
  scopes?: string
  /** Extra query params for the authorize URL (provider quirks). */
  extraAuthParams?: Record<string, string>
}

export interface OAuthTokenResult {
  accessToken: string
  refreshToken: string | null
  expiresAt: number | null
  /** Full token-endpoint response, for provider-specific extras (e.g. Asana's `data` user object). */
  raw: Record<string, unknown>
}

export const CALLBACK_PATH = '/oauth/callback'

export function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function redirectUri(port: number): string {
  return `http://localhost:${port}${CALLBACK_PATH}`
}

export function buildAuthorizeUrl(
  cfg: OAuthProviderConfig,
  params: { state: string; codeChallenge: string }
): string {
  const url = new URL(cfg.authorizeUrl)
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('redirect_uri', redirectUri(cfg.port))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('state', params.state)
  url.searchParams.set('code_challenge', params.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  if (cfg.scopes) url.searchParams.set('scope', cfg.scopes)
  for (const [k, v] of Object.entries(cfg.extraAuthParams ?? {})) {
    url.searchParams.set(k, v)
  }
  return url.toString()
}

export async function exchangeToken(
  cfg: OAuthProviderConfig,
  body: Record<string, string>
): Promise<OAuthTokenResult> {
  const res = await fetch(cfg.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(body).toString()
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Token exchange failed (${res.status}): ${text.slice(0, 300)}`)
  }
  const json = (await res.json()) as Record<string, unknown>
  const accessToken = json.access_token
  if (typeof accessToken !== 'string' || !accessToken) {
    throw new Error('Token response did not include an access token.')
  }
  return {
    accessToken,
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : null,
    expiresAt: typeof json.expires_in === 'number' ? Date.now() + json.expires_in * 1000 : null,
    raw: json
  }
}

/** Refresh grant — used when a stored access token has expired. */
export async function refreshAccessToken(
  cfg: OAuthProviderConfig,
  refreshToken: string
): Promise<OAuthTokenResult> {
  const result = await exchangeToken(cfg, {
    grant_type: 'refresh_token',
    client_id: cfg.clientId,
    refresh_token: refreshToken
  })
  // Providers may rotate or omit the refresh token on refresh; keep the old
  // one when none comes back.
  if (!result.refreshToken) result.refreshToken = refreshToken
  return result
}
