export type LoginFailure =
  | 'denied'
  | 'authorization_failed'
  | 'timeout'
  | 'port_unavailable'
  | 'listener_failed'
  | 'exchange_failed'
  | 'no_refresh_token'

export class LoginError extends Error {
  public readonly reason: LoginFailure

  constructor(reason: LoginFailure, message: string) {
    super(message)
    this.name = 'LoginError'
    this.reason = reason
  }
}
