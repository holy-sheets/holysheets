import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { LoginError } from '@/auth/LoginError'
import { loopbackLogin } from '@/auth/loopbackLogin'
import { codeChallengeOf } from '@/auth/pkce'
import {
  browse,
  startFakeGoogleOAuth,
  type FakeGoogleOAuth
} from '@/auth/testing/fakeGoogleOAuth'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const CLIENT = {
  clientId: 'client-id.apps.test',
  clientSecret: 'client-secret'
}

describe('loopbackLogin against a stand-in for Google', () => {
  let google: FakeGoogleOAuth

  beforeEach(async () => {
    google = await startFakeGoogleOAuth()
  })

  afterEach(async () => {
    await google.close()
  })

  /** Signs in the way a person would: by opening the address in a browser. */
  const signIn = (
    options: Partial<Parameters<typeof loopbackLogin>[0]> = {}
  ) => {
    const seen: {
      url?: string
      page?: Promise<{ status: number; text: string }>
    } = {}
    const result = loopbackLogin({
      client: CLIENT,
      scopes: [SCOPE],
      endpoints: google.endpoints,
      onAuthorizationUrl: url => {
        seen.url = url
      },
      openBrowser: url => {
        seen.page = browse(url)
      },
      ...options
    })
    return { result, seen }
  }

  it('signs in and returns the refresh token and the granted scopes', async () => {
    const { result, seen } = signIn()

    const signedIn = await result

    expect(google.issuedRefreshTokens).toHaveLength(1)
    expect(signedIn).toEqual({
      refreshToken: google.issuedRefreshTokens[0],
      scopes: [SCOPE]
    })
    await expect(seen.page).resolves.toMatchObject({
      status: 200,
      text: expect.stringContaining('Signed in')
    })
  })

  it('serves a page that shows nothing of the request and clears the address', async () => {
    const { result, seen } = signIn()
    await result

    const { text } = await (seen.page as Promise<{ text: string }>)
    const answer = google.tokenRequests[0]
    expect(text).toContain("history.replaceState(null, '', '/')")
    expect(text).not.toContain(answer.get('code') as string)
    expect(text).not.toContain(
      google.authorizationRequests[0].get('state') as string
    )
  })

  it('asks Google for a code with PKCE, a state and a loopback redirect', async () => {
    const { result, seen } = signIn({ scopes: [SCOPE, 'openid'] })
    await result

    const asked = google.authorizationRequests[0]
    expect(Object.fromEntries(asked)).toEqual({
      client_id: CLIENT.clientId,
      redirect_uri: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
      response_type: 'code',
      scope: `${SCOPE} openid`,
      code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
      state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      access_type: 'offline',
      prompt: 'consent'
    })
    expect(seen.url).toBe(
      `${google.endpoints.authorization}?${asked.toString()}`
    )
  })

  it('exchanges the code with the verifier that matches the challenge', async () => {
    const { result } = signIn()
    await result

    const asked = google.authorizationRequests[0]
    const exchange = google.tokenRequests[0]
    expect(Object.fromEntries(exchange)).toEqual({
      client_id: CLIENT.clientId,
      client_secret: CLIENT.clientSecret,
      code: expect.any(String),
      code_verifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      grant_type: 'authorization_code',
      redirect_uri: asked.get('redirect_uri')
    })
    expect(codeChallengeOf(exchange.get('code_verifier') as string)).toBe(
      asked.get('code_challenge')
    )
  })

  it('uses a new state and a new verifier for every sign-in', async () => {
    await signIn().result
    await signIn().result

    const [first, second] = google.authorizationRequests
    expect(first.get('state')).not.toBe(second.get('state'))
    expect(first.get('code_challenge')).not.toBe(second.get('code_challenge'))
  })

  it('sends no client secret when the client has none', async () => {
    await signIn({ client: { clientId: CLIENT.clientId } }).result

    expect(google.tokenRequests[0].has('client_secret')).toBe(false)
  })

  it('reports the scopes Google granted when they are fewer', async () => {
    google.grantedScope = SCOPE
    const { result } = signIn({ scopes: [SCOPE, 'openid'] })

    await expect(result).resolves.toMatchObject({ scopes: [SCOPE] })
  })

  it('listens on the requested port', async () => {
    const probe = createServer()
    await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve))
    const port = (probe.address() as AddressInfo).port
    await new Promise(resolve => probe.close(resolve))

    await signIn({ port }).result

    expect(google.authorizationRequests[0].get('redirect_uri')).toBe(
      `http://127.0.0.1:${port}`
    )
  })

  it('stops listening once the sign-in is over', async () => {
    const { result } = signIn()
    await result

    const redirectUri = google.authorizationRequests[0].get('redirect_uri')
    await expect(fetch(redirectUri as string)).rejects.toThrow()
  })

  it('fails when the person refuses access', async () => {
    google.consent = 'deny'
    const { result, seen } = signIn()

    await expect(result).rejects.toMatchObject({
      name: 'LoginError',
      reason: 'denied'
    })
    await expect(seen.page).resolves.toMatchObject({
      status: 400,
      text: expect.stringContaining('Access was not granted')
    })
    expect(google.tokenRequests).toHaveLength(0)
  })

  it('ignores an answer with the wrong state and keeps waiting', async () => {
    let forged: Promise<{ status: number; text: string }> | undefined
    const { result, seen } = signIn({
      openBrowser: async url => {
        const redirectUri = new URL(url).searchParams.get('redirect_uri')
        forged = browse(`${redirectUri}?code=stolen&state=guess`)
        await forged
        seen.page = browse(url)
      }
    })

    const signedIn = await result

    expect(signedIn.refreshToken).toBe(google.issuedRefreshTokens[0])
    await expect(forged).resolves.toMatchObject({ status: 400 })
    expect(google.tokenRequests).toHaveLength(1)
    expect(google.tokenRequests[0].get('code')).not.toBe('stolen')
  })

  it('ignores requests that are not the redirect', async () => {
    const strays: Promise<number>[] = []
    const { result, seen } = signIn({
      openBrowser: async url => {
        const redirectUri = new URL(url).searchParams.get('redirect_uri')
        const state = new URL(url).searchParams.get('state')
        strays.push(
          fetch(`${redirectUri}/favicon.ico`).then(r => r.status),
          fetch(`${redirectUri}/callback?code=x&state=${state}`).then(
            r => r.status
          ),
          fetch(`${redirectUri}?code=x&state=${state}`, {
            method: 'POST'
          }).then(r => r.status)
        )
        await Promise.all(strays)
        seen.page = browse(url)
      }
    })

    await expect(result).resolves.toBeDefined()
    await expect(Promise.all(strays)).resolves.toEqual([404, 404, 404])
    expect(google.tokenRequests).toHaveLength(1)
  })

  it('accepts the answer once', async () => {
    let release: () => void = () => {}
    google.beforeTokenAnswer = () =>
      new Promise<void>(resolve => {
        release = resolve
      })
    let replay: Promise<{ status: number; text: string }> | undefined
    const { result } = signIn({
      openBrowser: url => {
        void fetch(url, { redirect: 'manual' }).then(async response => {
          const answer = response.headers.get('location') as string
          void fetch(answer)
          // Wait for the first answer to reach the token endpoint, then
          // send the same answer again.
          while (google.tokenRequests.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 5))
          }
          replay = browse(answer)
          await replay
          release()
        })
      }
    })

    await expect(result).resolves.toBeDefined()
    await expect(replay).resolves.toMatchObject({ status: 400 })
    expect(google.tokenRequests).toHaveLength(1)
  })

  it('completes when the browser goes away during the exchange', async () => {
    let release: () => void = () => {}
    google.beforeTokenAnswer = () =>
      new Promise<void>(resolve => {
        release = resolve
      })
    const { result } = signIn({
      // Long enough to tell a completed sign-in from one that timed out.
      timeoutMs: 60_000,
      openBrowser: url => {
        void fetch(url, { redirect: 'manual' }).then(async response => {
          const tab = new AbortController()
          void fetch(response.headers.get('location') as string, {
            signal: tab.signal
          }).catch(() => {})
          while (google.tokenRequests.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 5))
          }
          // The person closes the tab before Google has answered.
          tab.abort()
          await new Promise(resolve => setTimeout(resolve, 20))
          release()
        })
      }
    })

    const signedIn = await result

    expect(signedIn.refreshToken).toBe(google.issuedRefreshTokens[0])
  })

  it('does not time out once the person is done, while Google answers', async () => {
    google.beforeTokenAnswer = () =>
      new Promise(resolve => setTimeout(resolve, 300))
    const { result } = signIn({ timeoutMs: 120 })

    const signedIn = await result

    expect(signedIn.refreshToken).toBe(google.issuedRefreshTokens[0])
  })

  it('gives up on an exchange that Google does not answer', async () => {
    let release: () => void = () => {}
    google.beforeTokenAnswer = () =>
      new Promise<void>(resolve => {
        release = resolve
      })
    const started = Date.now()
    const { result, seen } = signIn({ exchangeTimeoutMs: 60 })

    try {
      await expect(result).rejects.toMatchObject({
        reason: 'exchange_failed',
        message:
          'The sign-in could not be completed: Google could not be reached.'
      })
      expect(Date.now() - started).toBeLessThan(2000)
      await expect(seen.page).resolves.toMatchObject({ status: 502 })
    } finally {
      release()
    }
  })

  it('takes no answer after it has timed out', async () => {
    const { result, seen } = signIn({ openBrowser: undefined, timeoutMs: 30 })
    await expect(result).rejects.toMatchObject({ reason: 'timeout' })

    await browse(seen.url as string).catch(() => {})

    expect(google.tokenRequests).toHaveLength(0)
  })

  it('fails with what Google said when the exchange is refused', async () => {
    google.tokenAnswer = {
      status: 400,
      body: JSON.stringify({
        error: 'invalid_client',
        error_description: 'The OAuth client was not found.'
      })
    }
    const { result, seen } = signIn()

    await expect(result).rejects.toMatchObject({
      reason: 'exchange_failed',
      message:
        'Google refused to complete the sign-in: The OAuth client was not found.'
    })
    await expect(seen.page).resolves.toMatchObject({
      status: 502,
      text: expect.stringContaining('Sign-in failed')
    })
  })

  it.each([
    [JSON.stringify({ error: 'invalid_grant' }), 'invalid_grant'],
    ['<html>Bad gateway</html>', 'HTTP 503']
  ])('describes a refusal without a description', async (body, expected) => {
    google.tokenAnswer = { status: 503, body }

    await expect(signIn().result).rejects.toMatchObject({
      reason: 'exchange_failed',
      message: `Google refused to complete the sign-in: ${expected}`
    })
  })

  it('fails when Google cannot be reached for the exchange', async () => {
    const { result } = signIn({
      fetch: () => Promise.reject(new TypeError('fetch failed'))
    })

    await expect(result).rejects.toMatchObject({ reason: 'exchange_failed' })
  })

  it('fails when the answer has no refresh token', async () => {
    google.tokenAnswer = {
      status: 200,
      body: JSON.stringify({ access_token: 'only-this', expires_in: 3599 })
    }

    await expect(signIn().result).rejects.toMatchObject({
      reason: 'no_refresh_token'
    })
  })

  it('never puts a token in an error message', async () => {
    google.tokenAnswer = {
      status: 200,
      body: JSON.stringify({ access_token: 'secret-access-token' })
    }

    const error = await signIn().result.catch((e: Error) => e)

    expect(error).toBeInstanceOf(LoginError)
    expect((error as Error).message).not.toContain('secret-access-token')
  })

  it('fails when Google answers without a code', async () => {
    const { result } = signIn({
      openBrowser: url => {
        const params = new URL(url).searchParams
        void fetch(`${params.get('redirect_uri')}?state=${params.get('state')}`)
      }
    })

    await expect(result).rejects.toMatchObject({
      reason: 'authorization_failed'
    })
  })

  it('reports another error from Google by its code', async () => {
    const { result } = signIn({
      openBrowser: url => {
        const params = new URL(url).searchParams
        void fetch(
          `${params.get('redirect_uri')}?error=server_error&state=${params.get('state')}`
        )
      }
    })

    await expect(result).rejects.toMatchObject({
      reason: 'authorization_failed',
      message: 'Google did not complete the sign-in: server_error'
    })
  })

  it('does not print what the address carries as it is', async () => {
    const { result } = signIn({
      openBrowser: url => {
        const params = new URL(url).searchParams
        const error = encodeURIComponent('\u001b[2J<script>bad</script>')
        void fetch(
          `${params.get('redirect_uri')}?error=${error}&state=${params.get('state')}`
        )
      }
    })

    await expect(result).rejects.toMatchObject({
      message: 'Google did not complete the sign-in: 2Jscriptbadscript'
    })
  })

  it('gives up after the timeout', async () => {
    const { result } = signIn({ openBrowser: undefined, timeoutMs: 40 })

    await expect(result).rejects.toMatchObject({
      reason: 'timeout',
      message: 'The sign-in was not finished within 0 seconds.'
    })
  })

  it('still works when the browser cannot be opened', async () => {
    const { result, seen } = signIn({
      openBrowser: () => {
        setTimeout(() => void browse(seen.url as string), 10)
        throw new Error('no browser here')
      }
    })

    await expect(result).resolves.toBeDefined()
  })

  it('fails when the requested port is taken', async () => {
    const busy = createServer()
    await new Promise<void>(resolve => busy.listen(0, '127.0.0.1', resolve))
    const port = (busy.address() as AddressInfo).port

    try {
      await expect(signIn({ port }).result).rejects.toMatchObject({
        reason: 'port_unavailable'
      })
      expect(google.authorizationRequests).toHaveLength(0)
    } finally {
      await new Promise(resolve => busy.close(resolve))
    }
  })
})
