import { HolySheetsError } from '@/errors/HolySheetsError'
import { ErrorCodes } from '@/errors/ErrorCodes'

export class NotLoggedInError extends HolySheetsError {
  constructor(
    message = 'No saved Google sign-in was found. Run "npx holysheets login" first.'
  ) {
    super(message, ErrorCodes.NOT_LOGGED_IN)
    this.name = 'NotLoggedInError'
  }
}
