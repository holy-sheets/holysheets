import {
  assertCredentialsCanBeSaved,
  credentialsPath,
  writeStoredCredentials
} from '@/auth/credentialsStore'
import { loopbackLogin } from '@/auth/loopbackLogin'
import { resolveOAuthClient } from '@/auth/oauthClient'
import {
  DEFAULT_LOGIN_SCOPES,
  expandScope,
  wasGranted
} from '@/auth/oauthEndpoints'
import { revokeToken } from '@/auth/revokeToken'
import { openInBrowser } from '@/cli/openInBrowser'
import type { ParsedLoginFlags } from '@/cli/parse/parseLoginFlags'

export interface LoginCommandDependencies {
  env?: Record<string, string | undefined>
  login?: typeof loopbackLogin
  openBrowser?: (url: string) => void
  revoke?: (token: string) => Promise<boolean>
  /** Progress, for the person at the terminal. Not the command's result. */
  notify?: (line: string) => void
}

/**
 * Signs the person in to Google and saves the sign-in for scripts to use.
 * Resolves to the line that reports it.
 */
export async function runLoginCommand(
  flags: ParsedLoginFlags,
  {
    env = process.env,
    login = loopbackLogin,
    openBrowser = openInBrowser,
    revoke = revokeToken,
    notify = line => process.stderr.write(`${line}\n`)
  }: LoginCommandDependencies = {}
): Promise<string> {
  const client = resolveOAuthClient({ clientFile: flags.clientFile, env })
  // Found out now, not after the person has granted the access.
  const file = credentialsPath({ env })
  assertCredentialsCanBeSaved(file)
  const scopes =
    flags.scopes.length > 0
      ? [...new Set(flags.scopes.map(expandScope))]
      : [...DEFAULT_LOGIN_SCOPES]

  const result = await login({
    client,
    scopes,
    port: flags.port,
    timeoutMs:
      flags.timeoutSeconds === undefined
        ? undefined
        : flags.timeoutSeconds * 1000,
    openBrowser: flags.browser ? openBrowser : undefined,
    onAuthorizationUrl: url => {
      notify(
        flags.browser
          ? 'Opening Google in your browser to sign in. If it does not open, go to:'
          : 'To sign in, open this address in a browser on this machine:'
      )
      notify('')
      notify(`  ${url}`)
      notify('')
      notify('Waiting for the sign-in to finish...')
    }
  })

  const missing = scopes.filter(scope => !wasGranted(scope, result.scopes))
  if (result.scopes.length > 0 && missing.length === scopes.length) {
    // A sign-in that can do nothing that was asked of it is not kept, here
    // or at Google.
    const revoked = await revoke(result.refreshToken)
    throw new Error(
      [
        `None of the access that was asked for was granted: ${missing.join(', ')}.`,
        'The sign-in was not saved.',
        revoked
          ? 'The access that was just granted has been revoked.'
          : 'The access that was just granted could not be revoked. You can remove it at https://myaccount.google.com/connections'
      ].join(' ')
    )
  }
  if (result.scopes.length > 0 && missing.length > 0) {
    notify(`Not granted: ${missing.join(', ')}`)
  }

  try {
    writeStoredCredentials(
      {
        type: 'authorized_user',
        client_id: client.clientId,
        ...(client.clientSecret !== undefined && {
          client_secret: client.clientSecret
        }),
        refresh_token: result.refreshToken,
        scopes: result.scopes.length > 0 ? result.scopes : scopes
      },
      file
    )
  } catch {
    // The access exists at Google and nothing here holds it: take it back.
    const revoked = await revoke(result.refreshToken)
    throw new Error(
      [
        `The sign-in could not be saved to "${file}".`,
        revoked
          ? 'The access that was just granted has been revoked.'
          : 'The access that was just granted could not be revoked. You can remove it at https://myaccount.google.com/connections'
      ].join(' ')
    )
  }
  return `Signed in. The sign-in was saved to ${file}`
}
