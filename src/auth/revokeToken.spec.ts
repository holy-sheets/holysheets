import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GOOGLE_OAUTH_ENDPOINTS } from '@/auth/oauthEndpoints'
import { revokeToken } from '@/auth/revokeToken'
import {
  startFakeGoogleOAuth,
  type FakeGoogleOAuth
} from '@/auth/testing/fakeGoogleOAuth'

describe('revokeToken', () => {
  let google: FakeGoogleOAuth

  beforeEach(async () => {
    google = await startFakeGoogleOAuth()
  })

  afterEach(async () => {
    await google.close()
  })

  it('asks Google to revoke the token', async () => {
    google.issuedRefreshTokens.push('a-refresh-token')

    await expect(
      revokeToken('a-refresh-token', { endpoints: google.endpoints })
    ).resolves.toBe(true)
    expect(google.revokedTokens).toEqual(['a-refresh-token'])
  })

  it('is false when Google does not know the token', async () => {
    await expect(
      revokeToken('unknown', { endpoints: google.endpoints })
    ).resolves.toBe(false)
  })

  it('does not wait for an answer that never comes', async () => {
    const never: typeof fetch = (_, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new Error('aborted'))
        )
      })
    const started = Date.now()

    await expect(
      revokeToken('a-token', { fetch: never, timeoutMs: 40 })
    ).resolves.toBe(false)
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('is false when Google cannot be reached', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'))

    await expect(revokeToken('a-token', { fetch })).resolves.toBe(false)
    expect(fetch).toHaveBeenCalledWith(
      GOOGLE_OAUTH_ENDPOINTS.revocation,
      expect.objectContaining({ method: 'POST', body: 'token=a-token' })
    )
  })
})
