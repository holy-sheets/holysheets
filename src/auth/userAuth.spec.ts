import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { writeStoredCredentials } from '@/auth/credentialsStore'
import { userAuth } from '@/auth/userAuth'
import { ErrorCodes } from '@/errors/ErrorCodes'
import { NotLoggedInError } from '@/errors/NotLoggedInError'
import HolySheets from '@/index'

describe('userAuth', () => {
  let directory: string
  let file: string

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'holysheets-auth-'))
    file = path.join(directory, 'credentials.json')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(directory, { recursive: true, force: true })
  })

  const save = (client_secret?: string) =>
    writeStoredCredentials(
      {
        type: 'authorized_user',
        client_id: 'client-id',
        ...(client_secret !== undefined && { client_secret }),
        refresh_token: 'refresh-token'
      },
      file
    )

  it('gives credentials that renew themselves with the saved sign-in', async () => {
    save('client-secret')
    const auth = userAuth({ credentialsFile: file })
    // Where google-auth-library sends its HTTP requests.
    const request = vi.fn().mockResolvedValue({
      data: { access_token: 'fresh-access-token', expires_in: 3599 }
    })
    auth.transporter = { request } as never

    await expect(auth.getAccessToken()).resolves.toMatchObject({
      token: 'fresh-access-token'
    })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][0].url).toBe(
      'https://oauth2.googleapis.com/token'
    )
    expect(
      Object.fromEntries(new URLSearchParams(request.mock.calls[0][0].data))
    ).toEqual({
      client_id: 'client-id',
      client_secret: 'client-secret',
      grant_type: 'refresh_token',
      refresh_token: 'refresh-token'
    })
  })

  it('reads the file holysheets login writes by default', () => {
    save()
    vi.stubEnv('HOLYSHEETS_CREDENTIALS_FILE', file)

    expect(userAuth().credentials.refresh_token).toBe('refresh-token')
  })

  it('is on the default export', () => {
    save()

    expect(HolySheets.userAuth).toBe(userAuth)
    expect(
      HolySheets.userAuth({ credentialsFile: file }).credentials.refresh_token
    ).toBe('refresh-token')
  })

  it('says to sign in when there is no saved sign-in', () => {
    let thrown: unknown
    try {
      userAuth({ credentialsFile: file })
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(NotLoggedInError)
    expect(thrown).toMatchObject({
      name: 'NotLoggedInError',
      code: ErrorCodes.NOT_LOGGED_IN,
      message:
        'No saved Google sign-in was found. Run "npx holysheets login" first.'
    })
  })
})
