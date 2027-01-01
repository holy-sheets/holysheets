import { readFileSync } from 'node:fs'

export interface OAuthClient {
  clientId: string
  /**
   * Google issues one to desktop clients too. It is not confidential there:
   * the sign-in is protected by PKCE.
   */
  clientSecret?: string
}

/**
 * The OAuth client `holysheets login` signs in with when none is given.
 * None is published yet, so for now the command asks for one.
 */
export const BUILT_IN_OAUTH_CLIENT: OAuthClient | undefined = undefined

export const CLIENT_ID_VARIABLE = 'HOLYSHEETS_OAUTH_CLIENT_ID'
export const CLIENT_SECRET_VARIABLE = 'HOLYSHEETS_OAUTH_CLIENT_SECRET'

export class OAuthClientError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OAuthClientError'
  }
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/**
 * Reads the JSON file Google Cloud offers for download on an OAuth client of
 * type "Desktop app".
 */
export function readOAuthClientFile(file: string): OAuthClient {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new OAuthClientError(
      `The OAuth client file "${file}" cannot be read as JSON.`
    )
  }

  const root = (parsed ?? {}) as Record<string, unknown>
  if (root.web !== undefined && root.installed === undefined) {
    throw new OAuthClientError(
      `The OAuth client in "${file}" is of type "Web application", which cannot sign in from a terminal. Create one of type "Desktop app".`
    )
  }

  const client = (root.installed ?? root) as Record<string, unknown>
  if (!nonEmptyString(client.client_id)) {
    throw new OAuthClientError(
      `The OAuth client file "${file}" has no "client_id". Download the JSON of an OAuth client of type "Desktop app" from Google Cloud.`
    )
  }
  return {
    clientId: client.client_id,
    ...(nonEmptyString(client.client_secret) && {
      clientSecret: client.client_secret
    })
  }
}

export interface ResolveOAuthClientOptions {
  clientFile?: string
  env?: Record<string, string | undefined>
  builtIn?: OAuthClient
}

/**
 * Picks the OAuth client to sign in with: the file given on the command line,
 * then the environment, then the one that ships with the package.
 */
export function resolveOAuthClient({
  clientFile,
  env = process.env,
  builtIn = BUILT_IN_OAUTH_CLIENT
}: ResolveOAuthClientOptions = {}): OAuthClient {
  if (clientFile !== undefined) {
    return readOAuthClientFile(clientFile)
  }
  const clientId = env[CLIENT_ID_VARIABLE]
  if (nonEmptyString(clientId)) {
    const clientSecret = env[CLIENT_SECRET_VARIABLE]
    return {
      clientId,
      ...(nonEmptyString(clientSecret) && { clientSecret })
    }
  }
  if (builtIn !== undefined) {
    return builtIn
  }
  throw new OAuthClientError(
    [
      'There is no Google OAuth client to sign in with.',
      'Create an OAuth client of type "Desktop app" in Google Cloud, download its JSON file and run:',
      '  holysheets login --client-file <path to the JSON file>',
      `The client can also be given in ${CLIENT_ID_VARIABLE} and ${CLIENT_SECRET_VARIABLE}.`
    ].join('\n')
  )
}
