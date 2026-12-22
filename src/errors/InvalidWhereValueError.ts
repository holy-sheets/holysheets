import { HolySheetsError } from '@/errors/HolySheetsError'
import { ErrorCodes } from '@/errors/ErrorCodes'

export class InvalidWhereValueError extends HolySheetsError {
  constructor(message: string) {
    super(message, ErrorCodes.INVALID_WHERE)
    this.name = 'InvalidWhereValueError'
  }
}
