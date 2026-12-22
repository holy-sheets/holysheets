/**
 * Interface representing a service for interacting with sheets.
 */

import { sheets_v4 } from 'googleapis'
import { AuthClient } from '@/services/google-sheets/types/credentials.type'

/**
 * Retrieves multiple columns from the specified sheet.
 *
 * @param sheetName - The name of the sheet from which to retrieve the columns.
 * @param columnIndexes - An array of indexes of the columns to retrieve.
 * @returns A promise that resolves to a 2D array of strings representing the columns data.
 */
/**
 * Interface representing a service for interacting with Google Sheets.
 */
export interface AddSheetParams {
  title: string
  headers?: readonly string[]
  index?: number
  rowCount?: number
  columnCount?: number
}

export interface SheetsAdapterService {
  /**
   * Retrieves a single row from the specified sheet.
   *
   * @param sheetName - The name of the sheet from which to retrieve the row.
   * @param rowIndex - The index of the row to retrieve.
   * @returns A promise that resolves to an array of strings representing the row data.
   */
  getSingleRow: (sheetName: string, rowIndex: number) => Promise<string[]>

  /**
   * Retrieves multiple rows from the specified sheet.
   *
   * @param sheetName - The name of the sheet from which to retrieve the rows.
   * @param rowIndexes - An array of indexes of the rows to retrieve.
   * @returns A promise that resolves to a 2D array of strings representing the rows data.
   */
  getMultipleRows: (
    sheetName: string,
    rowIndexes: number[]
  ) => Promise<string[][]>

  /**
   * Retrieves multiple columns from the specified sheet.
   *
   * @param sheetName - The name of the sheet from which to retrieve the columns.
   * @param columnIndexes - An array of indexes of the columns to retrieve.
   * @param headerRow - The 1-based row holding the headers; values are read from the row below it (default = 1).
   * @returns A promise that resolves to a 2D array of strings representing the columns data.
   */
  getMultipleColumns: (
    sheetName: string,
    columnIndexes: number[],
    headerRow?: number
  ) => Promise<string[][]>

  /**
   * Clear multiple rows from the specified sheet.
   *
   * @param sheetName - The name of the sheet from which to retrieve the rows.
   * @param rowIndexes - An array of indexes of the rows to retrieve.
   * @returns A promise that resolves to a 2D array of strings representing the rows data.
   */
  clearMultipleRows: (sheetName: string, rowIndexes: number[]) => Promise<void>

  appendMultipleRows: (
    sheetName: string,
    rows: (string | null)[][]
  ) => Promise<void>

  /**
   * Gets the complete metadata of the spreadsheet.
   *
   * @returns A promise that resolves with the spreadsheet metadata.
   */
  getSpreadsheet: () => Promise<sheets_v4.Schema$Spreadsheet>

  /**
   * Gets the ID of the sheet with the specified name.
   *
   * @param sheetName - The name of the sheet.
   * @returns A promise that resolves with the ID of the sheet.
   */
  getSheetId: (sheetName: string) => Promise<number>

  /**
   * Deletes multiple rows from the specified sheet.
   *
   * @param sheetName - The name of the sheet from which to delete the rows.
   * @param rowIndexes - An array of 1-based row indexes to delete.
   * @returns A promise that resolves when the rows have been deleted.
   */
  deleteRows: (sheetName: string, rowIndexes: number[]) => Promise<void>

  /**
   * Updates multiple rows in the specified sheet.
   *
   * @param sheetName - The name of the sheet in which to update the rows.
   * @param rowIndexes - An array of 1-based row indexes to update.
   * @param data - A 2D array of values to write to each row.
   * @returns A promise that resolves when the rows have been updated.
   */
  updateMultipleRows: (
    sheetName: string,
    rowIndexes: number[],
    data: (string | null)[][]
  ) => Promise<void>

  /**
   * Adds a sheet to the spreadsheet, with its header row when headers are
   * given. Both are applied in one request: either the sheet exists with its
   * headers afterwards, or nothing changed.
   *
   * @param sheet - The title of the sheet and its optional headers, position and grid size.
   * @returns A promise that resolves with the properties of the new sheet.
   * @throws {SheetAlreadyExistsError} If the spreadsheet has a sheet with that title.
   */
  addSheet: (sheet: AddSheetParams) => Promise<sheets_v4.Schema$SheetProperties>

  /**
   * Gets the authentication client used to access the Google Sheets API.
   *
   * @returns {AuthClient} The authentication client.
   */
  getAuth: () => AuthClient
}
