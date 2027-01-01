import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { loopbackLogin } from '@/auth/loopbackLogin'
import { OAuthClientError } from '@/auth/oauthClient'
import { revokeToken } from '@/auth/revokeToken'
import {
  browse,
  startFakeGoogleOAuth,
  type FakeGoogleOAuth
} from '@/auth/testing/fakeGoogleOAuth'
import { runLoginCommand } from '@/cli/commands/runLoginCommand'
import { runLogoutCommand } from '@/cli/commands/runLogoutCommand'
import HolySheets from '@/index'

/**
 * The login and logout commands from end to end, with the real local
 * listener, the real file on disk and a stand-in for Google's servers.
 */
describe('holysheets login and logout', () => {
  const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file'
  let google: FakeGoogleOAuth
  let directory: string
  let file: string
  let env: Record<string, string | undefined>
  let lines: string[]

  beforeEach(async () => {
    google = await startFakeGoogleOAuth()
    directory = mkdtempSync(path.join(tmpdir(), 'holysheets-login-'))
    file = path.join(directory, 'config', 'holysheets', 'credentials.json')
    env = {
      HOLYSHEETS_CREDENTIALS_FILE: file,
      HOLYSHEETS_OAUTH_CLIENT_ID: 'env-client-id',
      HOLYSHEETS_OAUTH_CLIENT_SECRET: 'env-client-secret'
    }
    lines = []
  })

  afterEach(async () => {
    await google.close()
    rmSync(directory, { recursive: true, force: true })
  })

  const login = (
    flags: Partial<Parameters<typeof runLoginCommand>[0]> = {},
    openBrowser: (url: string) => void = url => void browse(url)
  ) =>
    runLoginCommand(
      { scopes: [], browser: true, ...flags },
      {
        env,
        login: options =>
          loopbackLogin({ ...options, endpoints: google.endpoints }),
        openBrowser,
        notify: line => lines.push(line)
      }
    )

  const logout = () =>
    runLogoutCommand({
      env,
      revoke: token => revokeToken(token, { endpoints: google.endpoints })
    })

  const saved = () => JSON.parse(readFileSync(file, 'utf8'))

  it('signs in and saves the sign-in for scripts to use', async () => {
    await expect(login()).resolves.toBe(
      `Signed in. The sign-in was saved to ${file}`
    )

    expect(saved()).toEqual({
      type: 'authorized_user',
      client_id: 'env-client-id',
      client_secret: 'env-client-secret',
      refresh_token: google.issuedRefreshTokens[0],
      scopes: [DRIVE_FILE]
    })
    expect(
      HolySheets.userAuth({ credentialsFile: file }).credentials.refresh_token
    ).toBe(google.issuedRefreshTokens[0])
  })

  it.runIf(process.platform !== 'win32')(
    'saves it where only the owner can read it',
    async () => {
      await login()

      expect(statSync(file).mode & 0o777).toBe(0o600)
    }
  )

  it('asks only for the files it creates, unless told otherwise', async () => {
    await login()
    await login({ scopes: ['spreadsheets', 'drive.file', 'spreadsheets'] })

    expect(google.authorizationRequests.map(r => r.get('scope'))).toEqual([
      DRIVE_FILE,
      `https://www.googleapis.com/auth/spreadsheets ${DRIVE_FILE}`
    ])
  })

  it('shows the address to open, and never the token', async () => {
    await login()

    expect(lines[0]).toBe(
      'Opening Google in your browser to sign in. If it does not open, go to:'
    )
    expect(lines).toContainEqual(
      expect.stringContaining(google.endpoints.authorization)
    )
    expect(lines.at(-1)).toBe('Waiting for the sign-in to finish...')
    expect(lines.join('\n')).not.toContain(google.issuedRefreshTokens[0])
  })

  it('leaves the browser alone with --no-browser', async () => {
    const openBrowser = vi.fn()
    const pending = login({ browser: false }, openBrowser)
    // The person copies the address from the terminal.
    await vi.waitFor(() => expect(lines.length).toBeGreaterThan(2))
    const address = lines.find(line => line.includes('http')) as string
    void browse(address.trim())
    await pending

    expect(openBrowser).not.toHaveBeenCalled()
    expect(lines[0]).toBe(
      'To sign in, open this address in a browser on this machine:'
    )
  })

  it('passes the port and the timeout on', async () => {
    const spy = vi.fn(loopbackLogin)
    const pending = runLoginCommand(
      { scopes: [], browser: false, port: 1, timeoutSeconds: 7 },
      { env, login: spy, notify: () => {} }
    )

    // Port 1 cannot be listened on without privileges, or is taken.
    await expect(pending).rejects.toBeDefined()
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ port: 1, timeoutMs: 7000 })
    )
  })

  it('uses the client from --client-file', async () => {
    const clientFile = path.join(directory, 'client.json')
    writeFileSync(
      clientFile,
      JSON.stringify({ installed: { client_id: 'file-client-id' } })
    )

    await login({ clientFile })

    expect(google.authorizationRequests[0].get('client_id')).toBe(
      'file-client-id'
    )
    expect(saved()).not.toHaveProperty('client_secret')
    expect(saved().client_id).toBe('file-client-id')
  })

  it('says which scopes were not granted, and saves the granted ones', async () => {
    google.grantedScope = DRIVE_FILE

    await login({ scopes: ['drive.file', 'spreadsheets'] })

    expect(lines).toContain(
      'Not granted: https://www.googleapis.com/auth/spreadsheets'
    )
    expect(saved().scopes).toEqual([DRIVE_FILE])
  })

  it('saves nothing when none of the scopes asked for was granted', async () => {
    google.grantedScope = 'openid'

    await expect(
      runLoginCommand(
        { scopes: ['drive.file', 'spreadsheets'], browser: true },
        {
          env,
          login: options =>
            loopbackLogin({ ...options, endpoints: google.endpoints }),
          openBrowser: url => void browse(url),
          revoke: token => revokeToken(token, { endpoints: google.endpoints }),
          notify: line => lines.push(line)
        }
      )
    ).rejects.toThrow(
      `None of the access that was asked for was granted: ${DRIVE_FILE}, https://www.googleapis.com/auth/spreadsheets. The sign-in was not saved. The access that was just granted has been revoked.`
    )

    expect(() => saved()).toThrow(/ENOENT/)
    expect(google.revokedTokens).toEqual(google.issuedRefreshTokens)
    expect(google.revokedTokens).toHaveLength(1)
  })

  it('keeps the earlier sign-in when nothing asked for was granted', async () => {
    await login()
    const first = saved()
    google.grantedScope = 'openid'

    await expect(
      runLoginCommand(
        { scopes: [], browser: true },
        {
          env,
          login: options =>
            loopbackLogin({ ...options, endpoints: google.endpoints }),
          openBrowser: url => void browse(url),
          revoke: () => Promise.resolve(false),
          notify: line => lines.push(line)
        }
      )
    ).rejects.toThrow(
      'The sign-in was not saved. The access that was just granted could not be revoked.'
    )

    expect(saved()).toEqual(first)
  })

  it('saves nothing when the person refuses', async () => {
    google.consent = 'deny'

    await expect(login()).rejects.toThrow(
      'The sign-in was cancelled in the browser.'
    )
    expect(() => saved()).toThrow(/ENOENT/)
  })

  it('keeps the earlier sign-in when a new one fails', async () => {
    await login()
    const first = saved()
    google.consent = 'deny'

    await expect(login()).rejects.toThrow()

    expect(saved()).toEqual(first)
  })

  it('replaces the earlier sign-in with a new one', async () => {
    await login()
    await login()

    expect(google.issuedRefreshTokens).toHaveLength(2)
    expect(saved().refresh_token).toBe(google.issuedRefreshTokens[1])
  })

  it('does not start without an OAuth client', async () => {
    env = { HOLYSHEETS_CREDENTIALS_FILE: file }

    await expect(login()).rejects.toThrow(OAuthClientError)
    expect(google.authorizationRequests).toHaveLength(0)
    expect(lines).toEqual([])
  })

  it('does not count email and profile as missing', async () => {
    google.grantedScope =
      'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile'

    await login({ scopes: ['openid', 'email', 'profile'] })

    expect(lines.join('\n')).not.toContain('Not granted')
  })

  it('finds out that the sign-in cannot be saved before asking for it', async () => {
    // A file where the directory should be.
    writeFileSync(path.join(directory, 'config'), 'in the way')

    await expect(login()).rejects.toThrow(
      `The sign-in cannot be saved to "${file}"`
    )
    expect(google.authorizationRequests).toHaveLength(0)
    expect(lines).toEqual([])
  })

  it.runIf(process.platform !== 'win32' && process.getuid?.() !== 0)(
    'takes the access back when the sign-in cannot be saved after all',
    async () => {
      const folder = path.dirname(file)
      const pending = runLoginCommand(
        { scopes: [], browser: true },
        {
          env,
          login: async options => {
            const result = await loopbackLogin({
              ...options,
              endpoints: google.endpoints
            })
            // The folder stops being writable while the person signs in.
            chmodSync(folder, 0o500)
            return result
          },
          openBrowser: url => void browse(url),
          revoke: token => revokeToken(token, { endpoints: google.endpoints }),
          notify: () => {}
        }
      )

      try {
        await expect(pending).rejects.toThrow(
          `The sign-in could not be saved to "${file}". The access that was just granted has been revoked.`
        )
        expect(google.revokedTokens).toEqual(google.issuedRefreshTokens)
        expect(google.revokedTokens).toHaveLength(1)
        expect(readdirSync(folder)).toEqual([])
      } finally {
        chmodSync(folder, 0o700)
      }
    }
  )

  it.runIf(process.platform !== 'win32' && process.getuid?.() !== 0)(
    'says so when the access cannot be taken back either',
    async () => {
      const folder = path.dirname(file)
      const pending = runLoginCommand(
        { scopes: [], browser: true },
        {
          env,
          login: async options => {
            const result = await loopbackLogin({
              ...options,
              endpoints: google.endpoints
            })
            chmodSync(folder, 0o500)
            return result
          },
          openBrowser: url => void browse(url),
          revoke: () => Promise.resolve(false),
          notify: () => {}
        }
      )

      try {
        await expect(pending).rejects.toThrow(
          'could not be revoked. You can remove it at https://myaccount.google.com/connections'
        )
      } finally {
        chmodSync(folder, 0o700)
      }
    }
  )

  it('signs out: revokes the access and removes the file', async () => {
    await login()

    await expect(logout()).resolves.toBe(
      `Signed out. Access was revoked at Google and ${file} was removed.`
    )
    expect(google.revokedTokens).toEqual(google.issuedRefreshTokens)
    expect(() => saved()).toThrow(/ENOENT/)
    expect(() => HolySheets.userAuth({ credentialsFile: file })).toThrow(
      'No saved Google sign-in was found.'
    )
  })

  it('removes the file even when Google does not confirm', async () => {
    await login()
    google.issuedRefreshTokens.length = 0

    const message = await logout()

    expect(message).toContain(`Signed out: ${file} was removed.`)
    expect(message).toContain('https://myaccount.google.com/connections')
    expect(() => saved()).toThrow(/ENOENT/)
  })

  it.each([
    ['text that is not JSON', 'not json'],
    [
      'the key of a service account',
      JSON.stringify({ type: 'service_account', private_key: 'a key' })
    ]
  ])('leaves a file alone when it holds %s', async (_, content) => {
    await login()
    writeFileSync(file, content)
    const revoke = vi.fn()

    await expect(runLogoutCommand({ env, revoke })).rejects.toThrow(
      `"${file}" does not hold a sign-in saved by holysheets, so it was left in place.`
    )
    expect(revoke).not.toHaveBeenCalled()
    expect(readFileSync(file, 'utf8')).toBe(content)
  })

  it('says so when there is nothing to sign out of', async () => {
    await expect(logout()).resolves.toBe(
      'There is no saved sign-in on this machine.'
    )
    expect(google.revokedTokens).toEqual([])
  })
})
