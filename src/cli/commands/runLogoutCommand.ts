import {
  credentialsPath,
  deleteStoredCredentials,
  readStoredCredentials,
  type StoredCredentials
} from '@/auth/credentialsStore'
import { revokeToken } from '@/auth/revokeToken'
import { NotLoggedInError } from '@/errors/NotLoggedInError'

export interface LogoutCommandDependencies {
  env?: Record<string, string | undefined>
  revoke?: (token: string) => Promise<boolean>
}

/**
 * Withdraws the access the saved sign-in gives and removes it from this
 * machine. Resolves to the line that reports it.
 */
export async function runLogoutCommand({
  env = process.env,
  revoke = revokeToken
}: LogoutCommandDependencies = {}): Promise<string> {
  const file = credentialsPath({ env })

  let stored: StoredCredentials | undefined
  try {
    stored = readStoredCredentials(file)
  } catch (error) {
    if (!(error instanceof NotLoggedInError)) {
      throw error
    }
    // Whatever this file is, it is not this command's to delete.
    throw new Error(
      `"${file}" does not hold a sign-in saved by holysheets, so it was left in place. Remove it by hand if it is not needed.`
    )
  }
  if (stored === undefined) {
    return 'There is no saved sign-in on this machine.'
  }

  const revoked = await revoke(stored.refresh_token)
  deleteStoredCredentials(file)
  if (revoked) {
    return `Signed out. Access was revoked at Google and ${file} was removed.`
  }
  return [
    `Signed out: ${file} was removed.`,
    'Google did not confirm that the access was revoked. You can remove it at https://myaccount.google.com/connections'
  ].join('\n')
}
