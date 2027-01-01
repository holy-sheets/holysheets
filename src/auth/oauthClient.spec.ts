import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  BUILT_IN_OAUTH_CLIENT,
  OAuthClientError,
  readOAuthClientFile,
  resolveOAuthClient
} from '@/auth/oauthClient'
import { expandScope, wasGranted } from '@/auth/oauthEndpoints'

describe('the OAuth client to sign in with', () => {
  let directory: string
  const fileWith = (content: unknown) => {
    const file = path.join(directory, 'client.json')
    writeFileSync(
      file,
      typeof content === 'string' ? content : JSON.stringify(content)
    )
    return file
  }

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'holysheets-client-'))
  })

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  describe('readOAuthClientFile', () => {
    it('reads the file Google Cloud offers for a desktop client', () => {
      const file = fileWith({
        installed: {
          client_id: 'id.apps.googleusercontent.com',
          project_id: 'a-project',
          auth_uri: 'https://accounts.google.com/o/oauth2/auth',
          token_uri: 'https://oauth2.googleapis.com/token',
          client_secret: 'secret',
          redirect_uris: ['http://localhost']
        }
      })

      expect(readOAuthClientFile(file)).toEqual({
        clientId: 'id.apps.googleusercontent.com',
        clientSecret: 'secret'
      })
    })

    it('reads a file with just the client', () => {
      expect(readOAuthClientFile(fileWith({ client_id: 'id' }))).toEqual({
        clientId: 'id'
      })
    })

    it('explains that a web client cannot be used', () => {
      const file = fileWith({ web: { client_id: 'id', client_secret: 's' } })

      expect(() => readOAuthClientFile(file)).toThrow(OAuthClientError)
      expect(() => readOAuthClientFile(file)).toThrow(/"Web application"/)
    })

    it.each([
      ['is not JSON', 'not json', /cannot be read as JSON/],
      ['does not exist', undefined, /cannot be read as JSON/],
      ['has no client ID', { installed: {} }, /has no "client_id"/],
      ['has an empty client ID', { client_id: ' ' }, /has no "client_id"/],
      ['holds null', 'null', /has no "client_id"/]
    ])('fails when the file %s', (_, content, message) => {
      const file =
        content === undefined
          ? path.join(directory, 'missing.json')
          : fileWith(content)

      expect(() => readOAuthClientFile(file)).toThrow(message)
    })
  })

  describe('resolveOAuthClient', () => {
    const builtIn = { clientId: 'built-in' }

    it('prefers the file given on the command line', () => {
      expect(
        resolveOAuthClient({
          clientFile: fileWith({ installed: { client_id: 'from-file' } }),
          env: { HOLYSHEETS_OAUTH_CLIENT_ID: 'from-env' },
          builtIn
        })
      ).toEqual({ clientId: 'from-file' })
    })

    it('then the environment', () => {
      expect(
        resolveOAuthClient({
          env: {
            HOLYSHEETS_OAUTH_CLIENT_ID: 'from-env',
            HOLYSHEETS_OAUTH_CLIENT_SECRET: 'env-secret'
          },
          builtIn
        })
      ).toEqual({ clientId: 'from-env', clientSecret: 'env-secret' })
      expect(
        resolveOAuthClient({
          env: { HOLYSHEETS_OAUTH_CLIENT_ID: 'from-env' },
          builtIn
        })
      ).toEqual({ clientId: 'from-env' })
    })

    it('then the client that ships with the package', () => {
      expect(
        resolveOAuthClient({
          env: { HOLYSHEETS_OAUTH_CLIENT_ID: '' },
          builtIn
        })
      ).toEqual(builtIn)
    })

    it('ignores a secret in the environment without a client ID', () => {
      expect(
        resolveOAuthClient({
          env: { HOLYSHEETS_OAUTH_CLIENT_SECRET: 'orphan' },
          builtIn
        })
      ).toEqual(builtIn)
    })

    it('says how to provide one when there is none', () => {
      expect(BUILT_IN_OAUTH_CLIENT).toBeUndefined()
      expect(() => resolveOAuthClient({ env: {} })).toThrow(OAuthClientError)
      expect(() => resolveOAuthClient({ env: {} })).toThrow(
        /holysheets login --client-file/
      )
    })
  })
})

describe('expandScope', () => {
  it.each([
    ['drive.file', 'https://www.googleapis.com/auth/drive.file'],
    ['spreadsheets', 'https://www.googleapis.com/auth/spreadsheets'],
    [
      'https://www.googleapis.com/auth/drive.file',
      'https://www.googleapis.com/auth/drive.file'
    ],
    ['openid', 'openid'],
    ['email', 'email'],
    ['profile', 'profile']
  ])('reads %s as %s', (given, expected) => {
    expect(expandScope(given)).toBe(expected)
  })
})

describe('wasGranted', () => {
  const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file'

  it('finds a scope among the granted ones', () => {
    expect(wasGranted(DRIVE_FILE, [DRIVE_FILE, 'openid'])).toBe(true)
    expect(wasGranted(DRIVE_FILE, ['openid'])).toBe(false)
    expect(wasGranted(DRIVE_FILE, [])).toBe(false)
  })

  it('knows the names Google gives email and profile', () => {
    const granted = [
      'openid',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile'
    ]

    expect(wasGranted('email', granted)).toBe(true)
    expect(wasGranted('profile', granted)).toBe(true)
    expect(wasGranted('email', ['email'])).toBe(true)
    expect(wasGranted('email', ['openid'])).toBe(false)
  })
})
