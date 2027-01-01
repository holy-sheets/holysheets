import {
  GOOGLE_OAUTH_ENDPOINTS,
  type OAuthEndpoints
} from '@/auth/oauthEndpoints'

export interface RevokeTokenOptions {
  endpoints?: OAuthEndpoints
  fetch?: typeof fetch
  /** How long to wait for Google's answer. */
  timeoutMs?: number
}

/**
 * Asks Google to withdraw the access a token gives. Resolves to whether
 * Google confirmed it.
 */
export async function revokeToken(
  token: string,
  {
    endpoints = GOOGLE_OAUTH_ENDPOINTS,
    fetch: fetchImpl = fetch,
    timeoutMs = 15_000
  }: RevokeTokenOptions = {}
): Promise<boolean> {
  try {
    const response = await fetchImpl(endpoints.revocation, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(timeoutMs)
    })
    return response.ok
  } catch {
    return false
  }
}
