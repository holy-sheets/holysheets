import { Auth, google } from 'googleapis'

import { credentialsPath, readStoredCredentials } from '@/auth/credentialsStore'
import { NotLoggedInError } from '@/errors/NotLoggedInError'

export interface UserAuthOptions {
  /**
   * File the sign-in was saved to. By default, the one `holysheets login`
   * writes.
   */
  credentialsFile?: string
}

/**
 * Credentials of the person who ran `holysheets login` on this machine, to
 * pass as `auth`. Access tokens are fetched and renewed as needed.
 *
 * @throws {NotLoggedInError} If there is no saved sign-in.
 */
export function userAuth(options: UserAuthOptions = {}): Auth.OAuth2Client {
  const file = options.credentialsFile ?? credentialsPath()
  const stored = readStoredCredentials(file)
  if (stored === undefined) {
    throw new NotLoggedInError()
  }
  const client = new google.auth.OAuth2(stored.client_id, stored.client_secret)
  client.setCredentials({ refresh_token: stored.refresh_token })
  return client
}
