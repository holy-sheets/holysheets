import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

import type { OAuthEndpoints } from '@/auth/oauthEndpoints'
import { codeChallengeOf } from '@/auth/pkce'

/**
 * A stand-in for Google's OAuth servers, for tests. It checks what the real
 * ones check in the desktop sign-in: the redirect goes to the loopback
 * address, the code is used once, by the client it was issued to, with the
 * PKCE verifier that matches the challenge.
 */
export interface FakeGoogleOAuth {
  endpoints: OAuthEndpoints
  /** What the person does on the consent page. */
  consent: 'allow' | 'deny'
  /** Scopes granted, when they differ from the ones asked for. */
  grantedScope?: string
  /** Answer of the token endpoint, in place of the real exchange. */
  tokenAnswer?: { status: number; body: string }
  /** Resolved before the token endpoint answers. */
  beforeTokenAnswer?: () => Promise<void>
  authorizationRequests: URLSearchParams[]
  tokenRequests: URLSearchParams[]
  revokedTokens: string[]
  issuedRefreshTokens: string[]
  close: () => Promise<void>
}

interface IssuedCode {
  clientId: string
  redirectUri: string
  codeChallenge: string
  scope: string
  used: boolean
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = ''
    request.setEncoding('utf8')
    request.on('data', chunk => (body += chunk))
    request.on('end', () => resolve(body))
    request.on('error', reject)
  })
}

export async function startFakeGoogleOAuth(): Promise<FakeGoogleOAuth> {
  const codes = new Map<string, IssuedCode>()
  const fake: FakeGoogleOAuth = {
    endpoints: { authorization: '', token: '', revocation: '' },
    consent: 'allow',
    authorizationRequests: [],
    tokenRequests: [],
    revokedTokens: [],
    issuedRefreshTokens: [],
    close: () =>
      new Promise(resolve => {
        server.close(() => resolve())
        server.closeAllConnections()
      })
  }

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const json = (status: number, body: unknown) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(body))
    }

    const handle = async () => {
      if (request.method === 'GET' && url.pathname === '/o/oauth2/v2/auth') {
        const params = url.searchParams
        fake.authorizationRequests.push(params)
        const redirectUri = params.get('redirect_uri') ?? ''
        const problem =
          params.get('response_type') !== 'code'
            ? 'response_type must be code'
            : !params.get('client_id')
              ? 'client_id is missing'
              : !/^http:\/\/127\.0\.0\.1:\d+$/.test(redirectUri)
                ? 'redirect_uri is not a loopback address'
                : params.get('code_challenge_method') !== 'S256'
                  ? 'code_challenge_method must be S256'
                  : !params.get('code_challenge')
                    ? 'code_challenge is missing'
                    : !params.get('scope')
                      ? 'scope is missing'
                      : undefined
        if (problem) {
          json(400, { error: 'invalid_request', error_description: problem })
          return
        }

        const answer = new URLSearchParams()
        if (fake.consent === 'deny') {
          answer.set('error', 'access_denied')
        } else {
          const code = randomBytes(16).toString('hex')
          codes.set(code, {
            clientId: params.get('client_id') as string,
            redirectUri,
            codeChallenge: params.get('code_challenge') as string,
            scope: params.get('scope') as string,
            used: false
          })
          answer.set('code', code)
        }
        const state = params.get('state')
        if (state !== null) {
          answer.set('state', state)
        }
        response.writeHead(302, {
          Location: `${redirectUri}?${answer.toString()}`
        })
        response.end()
        return
      }

      if (request.method === 'POST' && url.pathname === '/token') {
        const form = new URLSearchParams(await readBody(request))
        fake.tokenRequests.push(form)
        await fake.beforeTokenAnswer?.()
        if (fake.tokenAnswer) {
          response.writeHead(fake.tokenAnswer.status, {
            'Content-Type': 'application/json'
          })
          response.end(fake.tokenAnswer.body)
          return
        }

        const issued = codes.get(form.get('code') ?? '')
        const refuse = (description: string) =>
          json(400, { error: 'invalid_grant', error_description: description })
        if (form.get('grant_type') !== 'authorization_code') {
          json(400, { error: 'unsupported_grant_type' })
        } else if (!issued || issued.used) {
          refuse('Bad Request')
        } else if (issued.clientId !== form.get('client_id')) {
          refuse('The code was issued to another client.')
        } else if (issued.redirectUri !== form.get('redirect_uri')) {
          refuse('redirect_uri_mismatch')
        } else if (
          codeChallengeOf(form.get('code_verifier') ?? '') !==
          issued.codeChallenge
        ) {
          refuse('Invalid code verifier.')
        } else {
          issued.used = true
          const refreshToken = `fake-refresh-${randomBytes(8).toString('hex')}`
          fake.issuedRefreshTokens.push(refreshToken)
          json(200, {
            access_token: `fake-access-${randomBytes(8).toString('hex')}`,
            expires_in: 3599,
            refresh_token: refreshToken,
            scope: fake.grantedScope ?? issued.scope,
            token_type: 'Bearer'
          })
        }
        return
      }

      if (request.method === 'POST' && url.pathname === '/revoke') {
        const form = new URLSearchParams(await readBody(request))
        const token = form.get('token') ?? ''
        if (!fake.issuedRefreshTokens.includes(token)) {
          json(400, { error: 'invalid_token' })
          return
        }
        fake.revokedTokens.push(token)
        json(200, {})
        return
      }

      json(404, { error: 'not_found' })
    }

    handle().catch(() => response.destroy())
  })

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  fake.endpoints = {
    authorization: `${origin}/o/oauth2/v2/auth`,
    token: `${origin}/token`,
    revocation: `${origin}/revoke`
  }
  return fake
}

/**
 * What a browser does with the sign-in address: follows the redirects and
 * ends on the page the terminal serves.
 */
export async function browse(
  url: string
): Promise<{ status: number; text: string }> {
  const response = await fetch(url)
  return { status: response.status, text: await response.text() }
}
