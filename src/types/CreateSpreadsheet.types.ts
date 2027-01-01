import type { AuthClient } from '@/services/google-sheets/types/credentials.type'
import type { CreatedSheet } from '@/types/CreateSheet.types'

/** A sheet (tab) to create together with the spreadsheet. */
export interface CreateSpreadsheetSheet {
  /** Name of the sheet. */
  name: string
  /** Column names, written to the first row of the sheet. */
  headers?: readonly string[]
  /** Number of rows in the grid. Google's default is 1000. */
  rowCount?: number
  /**
   * Number of columns in the grid. Google's default is 26. It is raised to
   * fit the headers when there are more of them.
   */
  columnCount?: number
}

export interface CreateSpreadsheetOptions {
  /**
   * Who creates the spreadsheet. The file is created in this account's Drive
   * and belongs to it.
   */
  auth: AuthClient
  /** Name of the spreadsheet file. */
  title: string
  /**
   * The sheets (tabs) of the spreadsheet, in order. Without them, Google
   * creates one empty sheet and names it in the account's language.
   */
  sheets?: readonly CreateSpreadsheetSheet[]
  /** Locale of the spreadsheet, such as `en_US` or `pt_BR`. */
  locale?: string
  /** Time zone of the spreadsheet, such as `America/Sao_Paulo`. */
  timeZone?: string
}

export interface CreatedSpreadsheet {
  /** The ID to pass to `new HolySheets({ spreadsheetId, auth })`. */
  spreadsheetId: string
  /** Address of the spreadsheet in Google Sheets. */
  url: string
  title: string
  /** The sheets that were created, in order. */
  sheets: CreatedSheet[]
}
