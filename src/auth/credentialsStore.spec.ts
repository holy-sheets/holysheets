import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  assertCredentialsCanBeSaved,
  credentialsPath,
  deleteStoredCredentials,
  readStoredCredentials,
  writeStoredCredentials,
  type StoredCredentials
} from '@/auth/credentialsStore'
import { NotLoggedInError } from '@/errors/NotLoggedInError'
import { ErrorCodes } from '@/errors/ErrorCodes'

const CREDENTIALS: StoredCredentials = {
  type: 'authorized_user',
  client_id: 'client-id',
  client_secret: 'client-secret',
  refresh_token: 'refresh-token',
  scopes: ['https://www.googleapis.com/auth/drive.file']
}

const onPosix = process.platform !== 'win32'
const modeOf = (file: string) => statSync(file).mode & 0o777

describe('credentialsPath', () => {
  const home = path.join(path.sep, 'home', 'ada')

  it('defaults to the config directory in the home directory', () => {
    expect(credentialsPath({ env: {}, platform: 'linux', home })).toBe(
      path.join(home, '.config', 'holysheets', 'credentials.json')
    )
    expect(credentialsPath({ env: {}, platform: 'darwin', home })).toBe(
      path.join(home, '.config', 'holysheets', 'credentials.json')
    )
  })

  it('follows XDG_CONFIG_HOME when it is an absolute path', () => {
    const configHome = path.join(path.sep, 'custom', 'config')

    expect(
      credentialsPath({
        env: { XDG_CONFIG_HOME: configHome },
        platform: 'linux',
        home
      })
    ).toBe(path.join(configHome, 'holysheets', 'credentials.json'))
    expect(
      credentialsPath({
        env: { XDG_CONFIG_HOME: 'relative/config' },
        platform: 'linux',
        home
      })
    ).toBe(path.join(home, '.config', 'holysheets', 'credentials.json'))
  })

  it('uses the application data directory on Windows', () => {
    const appData = path.join(path.sep, 'Users', 'ada', 'AppData', 'Roaming')

    expect(
      credentialsPath({ env: { APPDATA: appData }, platform: 'win32', home })
    ).toBe(path.join(appData, 'holysheets', 'credentials.json'))
    expect(credentialsPath({ env: {}, platform: 'win32', home })).toBe(
      path.join(home, '.config', 'holysheets', 'credentials.json')
    )
  })

  it('gives way to HOLYSHEETS_CREDENTIALS_FILE', () => {
    expect(
      credentialsPath({
        env: {
          HOLYSHEETS_CREDENTIALS_FILE: path.join('somewhere', 'login.json'),
          XDG_CONFIG_HOME: path.join(path.sep, 'custom'),
          APPDATA: path.join(path.sep, 'appdata')
        },
        platform: 'win32',
        home
      })
    ).toBe(path.resolve('somewhere', 'login.json'))
  })
})

describe('the saved sign-in', () => {
  let directory: string
  let file: string

  beforeEach(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'holysheets-store-'))
    file = path.join(directory, 'nested', 'holysheets', 'credentials.json')
  })

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true })
  })

  it('is read back as it was written', () => {
    expect(writeStoredCredentials(CREDENTIALS, file)).toBe(file)

    expect(readStoredCredentials(file)).toEqual(CREDENTIALS)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(CREDENTIALS)
  })

  it.runIf(onPosix)('can be read by its owner only', () => {
    writeStoredCredentials(CREDENTIALS, file)

    expect(modeOf(file)).toBe(0o600)
    expect(modeOf(path.dirname(file))).toBe(0o700)
  })

  it.runIf(onPosix)(
    'replaces a file that others could read with one they cannot',
    () => {
      writeStoredCredentials({ ...CREDENTIALS, refresh_token: 'old' }, file)
      chmodSync(file, 0o644)

      writeStoredCredentials(CREDENTIALS, file)

      expect(modeOf(file)).toBe(0o600)
      expect(readStoredCredentials(file)?.refresh_token).toBe('refresh-token')
    }
  )

  it('leaves nothing but the file behind', () => {
    writeStoredCredentials(CREDENTIALS, file)
    writeStoredCredentials(CREDENTIALS, file)

    expect(readdirSync(path.dirname(file))).toEqual(['credentials.json'])
  })

  it('does not leave its draft behind when the save fails', () => {
    // A directory where the file should be: the draft cannot be moved in.
    mkdirSync(path.join(file, 'in-the-way'), { recursive: true })

    expect(() => writeStoredCredentials(CREDENTIALS, file)).toThrow()
    expect(readdirSync(path.dirname(file))).toEqual(['credentials.json'])
  })

  describe('assertCredentialsCanBeSaved', () => {
    it('creates the directory and accepts a file that is not there yet', () => {
      expect(() => assertCredentialsCanBeSaved(file)).not.toThrow()
      expect(existsSync(path.dirname(file))).toBe(true)
      expect(existsSync(file)).toBe(false)
    })

    it('accepts a file that is already there', () => {
      writeStoredCredentials(CREDENTIALS, file)

      expect(() => assertCredentialsCanBeSaved(file)).not.toThrow()
      expect(readStoredCredentials(file)).toEqual(CREDENTIALS)
    })

    it('refuses a path under something that is not a directory', () => {
      writeFileSync(path.join(directory, 'nested'), 'a file')

      expect(() => assertCredentialsCanBeSaved(file)).toThrow(
        `The sign-in cannot be saved to "${file}": "${path.dirname(file)}" cannot be written to.`
      )
    })

    it('refuses a path that is a directory', () => {
      mkdirSync(file, { recursive: true })

      expect(() => assertCredentialsCanBeSaved(file)).toThrow(
        `The sign-in cannot be saved to "${file}": it is a directory.`
      )
    })

    it.runIf(onPosix && process.getuid?.() !== 0)(
      'refuses a directory that cannot be written to',
      () => {
        mkdirSync(path.dirname(file), { recursive: true })
        chmodSync(path.dirname(file), 0o500)

        try {
          expect(() => assertCredentialsCanBeSaved(file)).toThrow(
            /cannot be written to\.$/
          )
        } finally {
          chmodSync(path.dirname(file), 0o700)
        }
      }
    )
  })

  it('is undefined when nothing was saved', () => {
    expect(readStoredCredentials(file)).toBeUndefined()
  })

  it.each([
    ['text that is not JSON', 'not json'],
    ['JSON that is not an object', '"a string"'],
    ['null', 'null'],
    [
      'another kind of credentials',
      JSON.stringify({ type: 'service_account', client_id: 'x' })
    ],
    [
      'a sign-in without a refresh token',
      JSON.stringify({ type: 'authorized_user', client_id: 'x' })
    ],
    [
      'a sign-in without a client',
      JSON.stringify({ type: 'authorized_user', refresh_token: 'x' })
    ]
  ])('is refused when the file holds %s', (_, content) => {
    writeStoredCredentials(CREDENTIALS, file)
    writeFileSync(file, content)

    let thrown: unknown
    try {
      readStoredCredentials(file)
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(NotLoggedInError)
    expect(thrown).toMatchObject({
      code: ErrorCodes.NOT_LOGGED_IN,
      message: `The saved Google sign-in in "${file}" cannot be used. Run "npx holysheets login" again.`
    })
  })

  it('reports other failures to read as they are', () => {
    // A directory where the file should be.
    expect(() => readStoredCredentials(directory)).toThrow(/EISDIR/)
  })

  it('is removed, and says whether there was one', () => {
    writeStoredCredentials(CREDENTIALS, file)

    expect(deleteStoredCredentials(file)).toBe(true)
    expect(readStoredCredentials(file)).toBeUndefined()
    expect(deleteStoredCredentials(file)).toBe(false)
  })

  it('does not hide a failure to remove', () => {
    writeStoredCredentials(CREDENTIALS, file)

    // rmSync without "recursive" refuses a directory.
    expect(() => deleteStoredCredentials(path.dirname(file))).toThrow()
    expect(readStoredCredentials(file)).toEqual(CREDENTIALS)
  })
})
