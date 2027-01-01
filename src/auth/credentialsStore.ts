import {
  accessSync,
  constants,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

import { NotLoggedInError } from '@/errors/NotLoggedInError'

/**
 * What `holysheets login` saves. It is the "authorized user" format of
 * Google's own tools, so other Google libraries can read the file too.
 */
export interface StoredCredentials {
  type: 'authorized_user'
  client_id: string
  client_secret?: string
  refresh_token: string
  /** The scopes the person granted. */
  scopes?: string[]
}

export const CREDENTIALS_FILE_VARIABLE = 'HOLYSHEETS_CREDENTIALS_FILE'

interface CredentialsPathInput {
  env?: Record<string, string | undefined>
  platform?: string
  home?: string
}

/** Where the sign-in is saved on this machine. */
export function credentialsPath({
  env = process.env,
  platform = process.platform,
  home = homedir()
}: CredentialsPathInput = {}): string {
  const explicit = env[CREDENTIALS_FILE_VARIABLE]
  if (explicit) {
    return path.resolve(explicit)
  }
  if (platform === 'win32' && env.APPDATA) {
    return path.join(env.APPDATA, 'holysheets', 'credentials.json')
  }
  const configHome =
    env.XDG_CONFIG_HOME && path.isAbsolute(env.XDG_CONFIG_HOME)
      ? env.XDG_CONFIG_HOME
      : path.join(home, '.config')
  return path.join(configHome, 'holysheets', 'credentials.json')
}

function isMissingFile(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'ENOENT'
}

/**
 * Reads the saved sign-in, or `undefined` when there is none.
 *
 * @throws {NotLoggedInError} If the file is there but is not a saved sign-in.
 */
export function readStoredCredentials(
  file: string = credentialsPath()
): StoredCredentials | undefined {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch (error) {
    if (isMissingFile(error)) {
      return undefined
    }
    throw error
  }

  let parsed: Partial<StoredCredentials> | null = null
  try {
    parsed = JSON.parse(text)
  } catch {
    // Reported below, with the other ways the file can be wrong.
  }
  if (
    parsed === null ||
    typeof parsed !== 'object' ||
    parsed.type !== 'authorized_user' ||
    typeof parsed.client_id !== 'string' ||
    typeof parsed.refresh_token !== 'string'
  ) {
    throw new NotLoggedInError(
      `The saved Google sign-in in "${file}" cannot be used. Run "npx holysheets login" again.`
    )
  }
  return parsed as StoredCredentials
}

/**
 * Saves the sign-in where only this user can read it, and returns the path.
 */
export function writeStoredCredentials(
  credentials: StoredCredentials,
  file: string = credentialsPath()
): string {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  // Written aside and moved into place, so the token is never in a file that
  // an earlier, more permissive mode left readable by others.
  const draft = `${file}.${process.pid}.tmp`
  rmSync(draft, { force: true })
  try {
    writeFileSync(draft, `${JSON.stringify(credentials, null, 2)}\n`, {
      mode: 0o600,
      flag: 'wx'
    })
    renameSync(draft, file)
  } catch (error) {
    // The draft holds the token: it does not outlive a failed save.
    rmSync(draft, { force: true })
    throw error
  }
  return file
}

/**
 * Checks that a sign-in can be saved to the file, before the person is asked
 * to sign in. Creates the directory if it is missing.
 *
 * @throws {Error} With the reason, when it cannot.
 */
export function assertCredentialsCanBeSaved(
  file: string = credentialsPath()
): void {
  const refuse = (reason: string) =>
    new Error(`The sign-in cannot be saved to "${file}": ${reason}`)
  const directory = path.dirname(file)
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    accessSync(directory, constants.W_OK)
  } catch {
    throw refuse(`"${directory}" cannot be written to.`)
  }
  let isDirectory = false
  try {
    isDirectory = statSync(file).isDirectory()
  } catch {
    // Not there yet, which is fine.
  }
  if (isDirectory) {
    throw refuse('it is a directory.')
  }
}

/** Removes the saved sign-in. Returns whether there was one. */
export function deleteStoredCredentials(
  file: string = credentialsPath()
): boolean {
  try {
    rmSync(file)
    return true
  } catch (error) {
    if (isMissingFile(error)) {
      return false
    }
    throw error
  }
}
