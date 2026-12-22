import { HolySheetsError } from '@/errors/HolySheetsError'
import { ErrorCodes } from '@/errors/ErrorCodes'

export class SheetAlreadyExistsError extends HolySheetsError {
  constructor(sheetName: string) {
    super(
      `A sheet named "${sheetName}" already exists.`,
      ErrorCodes.SHEET_ALREADY_EXISTS
    )
    this.name = 'SheetAlreadyExistsError'
  }
}
