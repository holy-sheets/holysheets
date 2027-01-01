export interface OAuthEndpoints {
  authorization: string
  token: string
  revocation: string
}

export const GOOGLE_OAUTH_ENDPOINTS: OAuthEndpoints = {
  authorization: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  revocation: 'https://oauth2.googleapis.com/revoke'
}

const SCOPE_PREFIX = 'https://www.googleapis.com/auth/'

/**
 * Lets the sign-in reach only the files it creates or that the person opens
 * with it. Their other spreadsheets stay out of reach.
 */
export const DEFAULT_LOGIN_SCOPES: readonly string[] = [
  `${SCOPE_PREFIX}drive.file`
]

const UNPREFIXED_SCOPES = new Set(['openid', 'email', 'profile'])

/**
 * Google reports `email` and `profile` as granted under these names.
 */
const GRANTED_AS: Record<string, string> = {
  email: `${SCOPE_PREFIX}userinfo.email`,
  profile: `${SCOPE_PREFIX}userinfo.profile`
}

/** Whether a scope that was asked for is among the ones Google granted. */
export function wasGranted(scope: string, granted: readonly string[]): boolean {
  return granted.includes(scope) || granted.includes(GRANTED_AS[scope] ?? scope)
}

/** Accepts `drive.file` for `https://www.googleapis.com/auth/drive.file`. */
export function expandScope(scope: string): string {
  if (scope.includes('://') || UNPREFIXED_SCOPES.has(scope)) {
    return scope
  }
  return `${SCOPE_PREFIX}${scope}`
}
