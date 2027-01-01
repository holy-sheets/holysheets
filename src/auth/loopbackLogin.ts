import {
  createServer,
  type IncomingMessage,
  type ServerResponse
} from 'node:http'
import type { AddressInfo } from 'node:net'

import { LoginError } from '@/auth/LoginError'
import type { OAuthClient } from '@/auth/oauthClient'
import {
  GOOGLE_OAUTH_ENDPOINTS,
  type OAuthEndpoints
} from '@/auth/oauthEndpoints'
import { codeChallengeOf, randomUrlSafeString, sameSecret } from '@/auth/pkce'

const LOOPBACK_HOST = '127.0.0.1'
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000
const DEFAULT_EXCHANGE_TIMEOUT_MS = 30 * 1000
/** How long the browser is given to receive its page before the listener goes. */
const FLUSH_MS = 2000

export interface LoopbackLoginOptions {
  client: OAuthClient
  scopes: readonly string[]
  endpoints?: OAuthEndpoints
  /** Port to listen on for the redirect. Any free port by default. */
  port?: number
  /** How long to wait for the person to finish in the browser. */
  timeoutMs?: number
  /** How long to wait for Google to turn the code into tokens. */
  exchangeTimeoutMs?: number
  /** Called with the address the person has to open, before anything else. */
  onAuthorizationUrl?: (url: string) => void
  /** Opens the address in a browser. Failures are ignored. */
  openBrowser?: (url: string) => void | Promise<void>
  fetch?: typeof fetch
}

export interface LoginResult {
  refreshToken: string
  /** The scopes the person granted, which can be fewer than were asked for. */
  scopes: string[]
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * An OAuth error code as it can be shown in a terminal: what arrives in the
 * address is not printed as it is.
 */
function errorCode(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 64) || 'unknown error'
}

function page(title: string, message: string): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>holysheets: ${escapeHtml(title)}</title>`,
    '<body style="font-family: system-ui, sans-serif; margin: 4rem auto; max-width: 32rem; padding: 0 1rem; text-align: center">',
    `<h1>${escapeHtml(title)}</h1>`,
    `<p>${escapeHtml(message)}</p>`,
    // Takes the authorization code out of the address bar and the history.
    "<script>history.replaceState(null, '', '/')</script>",
    '</html>'
  ].join('\n')
}

/**
 * Sends a page and resolves once it is on its way, or cannot be sent: the
 * browser may have gone away by now, and that must not hold anything up.
 */
function respond(
  response: ServerResponse,
  status: number,
  html: string
): Promise<void> {
  return new Promise(resolve => {
    if (response.destroyed || response.socket?.destroyed !== false) {
      resolve()
      return
    }
    response.once('close', resolve)
    response.once('error', () => resolve())
    response.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      Connection: 'close'
    })
    response.end(html, () => resolve())
  })
}

async function exchangeCode(
  code: string,
  codeVerifier: string,
  redirectUri: string,
  client: OAuthClient,
  tokenEndpoint: string,
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<LoginResult> {
  const form = new URLSearchParams({
    client_id: client.clientId,
    code,
    code_verifier: codeVerifier,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri
  })
  if (client.clientSecret !== undefined) {
    form.set('client_secret', client.clientSecret)
  }

  let status: number
  let body: Record<string, unknown> = {}
  try {
    const response = await fetchImpl(tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(timeoutMs)
    })
    status = response.status
    try {
      body = (await response.json()) as Record<string, unknown>
    } catch {
      // A body that is not JSON is reported by its status below.
    }
  } catch {
    throw new LoginError(
      'exchange_failed',
      'The sign-in could not be completed: Google could not be reached.'
    )
  }

  if (status < 200 || status >= 300) {
    const reason =
      typeof body.error_description === 'string'
        ? body.error_description
        : typeof body.error === 'string'
          ? body.error
          : `HTTP ${status}`
    throw new LoginError(
      'exchange_failed',
      `Google refused to complete the sign-in: ${reason}`
    )
  }
  if (typeof body.refresh_token !== 'string' || body.refresh_token === '') {
    throw new LoginError(
      'no_refresh_token',
      'Google completed the sign-in without a refresh token, so it cannot be saved.'
    )
  }
  return {
    refreshToken: body.refresh_token,
    scopes:
      typeof body.scope === 'string'
        ? body.scope.split(' ').filter(Boolean)
        : []
  }
}

/**
 * Signs a person in to Google from a terminal: opens the consent page in
 * their browser and receives the answer on a local port (the loopback flow
 * for desktop apps, with PKCE).
 */
export async function loopbackLogin({
  client,
  scopes,
  endpoints = GOOGLE_OAUTH_ENDPOINTS,
  port = 0,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  exchangeTimeoutMs = DEFAULT_EXCHANGE_TIMEOUT_MS,
  onAuthorizationUrl,
  openBrowser,
  fetch: fetchImpl = fetch
}: LoopbackLoginOptions): Promise<LoginResult> {
  const codeVerifier = randomUrlSafeString()
  const state = randomUrlSafeString()

  let redirectUri = ''
  // Whether an answer is still awaited. It is taken once, and not at all
  // after the sign-in has timed out.
  let waiting = true
  const deadline: { timer?: ReturnType<typeof setTimeout> } = {}
  // Pages still on their way to the browser.
  const pages: Promise<void>[] = []
  const send = (response: ServerResponse, status: number, html: string) => {
    pages.push(respond(response, status, html))
  }
  let settle: {
    resolve: (result: LoginResult) => void
    reject: (error: Error) => void
  }
  const outcome = new Promise<LoginResult>((resolve, reject) => {
    settle = { resolve, reject }
  })
  // A failure that arrives before anything waits on the outcome (while the
  // browser is being opened, say) must not count as unhandled.
  outcome.catch(() => {})

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    let url: URL | undefined
    try {
      url = new URL(request.url ?? '/', `http://${LOOPBACK_HOST}`)
    } catch {
      // Answered as not found below.
    }
    if (url === undefined || request.method !== 'GET' || url.pathname !== '/') {
      send(response, 404, page('Not found', 'There is nothing here.'))
      return
    }
    // The state proves the request is the answer to this sign-in, and it is
    // accepted once.
    if (!waiting || !sameSecret(url.searchParams.get('state') ?? '', state)) {
      send(
        response,
        400,
        page(
          'Sign-in failed',
          'This address does not belong to a sign-in that is in progress.'
        )
      )
      return
    }
    waiting = false
    // The person is done. What is left is between this process and Google,
    // and has its own time limit: a token Google issues is never dropped
    // because the person took long to get here.
    clearTimeout(deadline.timer)

    const error = url.searchParams.get('error')
    const code = url.searchParams.get('code')
    if (error !== null || code === null) {
      const denied = error === 'access_denied'
      send(
        response,
        400,
        page(
          'Sign-in failed',
          denied
            ? 'Access was not granted. You can close this tab.'
            : 'Google did not complete the sign-in. You can close this tab.'
        )
      )
      settle.reject(
        denied
          ? new LoginError(
              'denied',
              'The sign-in was cancelled in the browser.'
            )
          : new LoginError(
              'authorization_failed',
              `Google did not complete the sign-in: ${error === null ? 'no authorization code was returned' : errorCode(error)}`
            )
      )
      return
    }

    try {
      const result = await exchangeCode(
        code,
        codeVerifier,
        redirectUri,
        client,
        endpoints.token,
        fetchImpl,
        exchangeTimeoutMs
      )
      send(
        response,
        200,
        page(
          'Signed in',
          'holysheets now has access. You can close this tab and go back to the terminal.'
        )
      )
      settle.resolve(result)
    } catch (failure) {
      send(
        response,
        502,
        page(
          'Sign-in failed',
          'The sign-in could not be completed. The terminal has the details.'
        )
      )
      settle.reject(failure as Error)
    }
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(() => {
      response.destroy()
    })
  })

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, LOOPBACK_HOST, () => {
        server.off('error', reject)
        resolve()
      })
    })
  } catch {
    throw new LoginError(
      'port_unavailable',
      `Port ${port} on ${LOOPBACK_HOST} cannot be used for the sign-in. Try another one with --port, or leave it out.`
    )
  }

  // A listener that breaks while waiting ends the sign-in instead of the
  // process.
  server.on('error', () => {
    waiting = false
    settle.reject(
      new LoginError(
        'listener_failed',
        'The local listener for the sign-in stopped working.'
      )
    )
  })

  deadline.timer = setTimeout(() => {
    waiting = false
    settle.reject(
      new LoginError(
        'timeout',
        `The sign-in was not finished within ${Math.round(timeoutMs / 1000)} seconds.`
      )
    )
  }, timeoutMs)

  try {
    redirectUri = `http://${LOOPBACK_HOST}:${(server.address() as AddressInfo).port}`
    const authorizationUrl = new URL(endpoints.authorization)
    authorizationUrl.search = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes.join(' '),
      code_challenge: codeChallengeOf(codeVerifier),
      code_challenge_method: 'S256',
      state,
      // Ask for a refresh token every time, so a second sign-in on the same
      // account replaces the saved one instead of coming back without it.
      access_type: 'offline',
      prompt: 'consent'
    }).toString()

    onAuthorizationUrl?.(authorizationUrl.toString())
    if (openBrowser) {
      try {
        await openBrowser(authorizationUrl.toString())
      } catch {
        // The address was already shown: the person can open it by hand.
      }
    }
    return await outcome
  } finally {
    clearTimeout(deadline.timer)
    // Let the browser get its page, without waiting on a browser that left.
    let flush: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      Promise.all(pages),
      new Promise<void>(resolve => {
        flush = setTimeout(resolve, FLUSH_MS)
      })
    ])
    clearTimeout(flush)
    server.close()
    // Not in Node before 18.2.
    ;(server as { closeAllConnections?: () => void }).closeAllConnections?.()
  }
}
