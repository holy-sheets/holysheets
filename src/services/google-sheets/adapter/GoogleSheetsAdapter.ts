import { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import { AuthClient } from '@/services/google-sheets/types/credentials.type'
import { SheetsAdapterService } from '@/types/SheetsAdapterService'
import { google, sheets_v4 } from 'googleapis'
import { IGoogleSheetsService } from '../IGoogleSheetsService'
import { GoogleSheetsService } from '../GoogleSheetsService'
import {
  getSingleColumnNotation,
  getSingleRowNotation
} from '../helpers/notation'
import { SheetNotFoundError } from '@/errors/SheetNotFoundError'

export class GoogleSheetsAdapter implements SheetsAdapterService {
  private readonly sheets: sheets_v4.Sheets
  private readonly spreadsheetId: string
  private readonly sheetService: IGoogleSheetsService

  constructor(credentials: HolySheetsCredentials, sheets?: sheets_v4.Sheets) {
    this.spreadsheetId = credentials.spreadsheetId
    this.sheets =
      sheets ?? google.sheets({ version: 'v4', auth: credentials.auth })
    this.sheetService = new GoogleSheetsService(credentials, this.sheets)
  }

  async getSingleRow(sheetName: string, rowIndex: number): Promise<string[]> {
    const notation = getSingleRowNotation(sheetName, rowIndex)
    // The API omits `values` entirely when the row is empty.
    return this.sheetService.getValues(notation).then(values => values[0] ?? [])
  }

  async getMultipleRows(
    sheetName: string,
    rowIndexes: number[]
  ): Promise<string[][]> {
    if (rowIndexes.length === 0) {
      return []
    }
    const notations = rowIndexes.map(index =>
      getSingleRowNotation(sheetName, index)
    )
    const response = await this.sheetService.batchGetValues(notations)
    // A blank row comes back without values; represent it as an empty row.
    return response.map(row => row[0] ?? [])
  }

  async appendMultipleRows(
    sheetName: string,
    rows: (string | null)[][]
  ): Promise<void> {
    if (rows.length === 0) {
      return
    }
    await this.sheetService.appendValues(sheetName, rows)
  }

  async getMultipleColumns(
    sheetName: string,
    columnIndexes: number[],
    headerRow = 1
  ): Promise<string[][]> {
    if (columnIndexes.length === 0) {
      return []
    }
    const notations = columnIndexes.map(index =>
      getSingleColumnNotation(sheetName, index, headerRow)
    )
    const response = await this.sheetService.batchGetValues(notations)
    // An empty cell in the middle of a column comes back as an empty array.
    return response.map(column => column.map(cell => cell[0] ?? ''))
  }

  async clearMultipleRows(
    sheetName: string,
    rowIndexes: number[]
  ): Promise<void> {
    if (rowIndexes.length === 0) {
      return
    }
    const notations = rowIndexes.map(index =>
      getSingleRowNotation(sheetName, index)
    )
    await this.sheetService.batchClearValues(notations)
  }

  async deleteRows(sheetName: string, rowIndexes: number[]): Promise<void> {
    // The API rejects a batchUpdate without requests.
    if (rowIndexes.length === 0) {
      return
    }
    const sheetId = await this.getSheetId(sheetName)
    // Sort descending so we delete from bottom to top, avoiding index shifting.
    // Deduplicate: deleting the same index twice would remove the row below it.
    const sorted = [...new Set(rowIndexes)].sort((a, b) => b - a)
    const requests = sorted.map(rowIndex => ({
      deleteDimension: {
        range: {
          sheetId,
          dimension: 'ROWS' as const,
          startIndex: rowIndex - 1, // Sheets API uses 0-based index
          endIndex: rowIndex
        }
      }
    }))
    await this.sheets.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: { requests }
    })
  }

  async updateMultipleRows(
    sheetName: string,
    rowIndexes: number[],
    data: (string | null)[][]
  ): Promise<void> {
    if (rowIndexes.length === 0) {
      return
    }
    const batchData = rowIndexes.map((rowIndex, i) => ({
      range: getSingleRowNotation(sheetName, rowIndex),
      values: [data[i]]
    }))
    await this.sheetService.batchUpdateValues(batchData)
  }

  async getSpreadsheet(): Promise<sheets_v4.Schema$Spreadsheet> {
    const response = await this.sheets.spreadsheets.get({
      spreadsheetId: this.spreadsheetId
    })
    return response.data
  }

  async getSheetId(sheetName: string): Promise<number> {
    const spreadsheet = await this.getSpreadsheet()
    const sheet = spreadsheet.sheets?.find(
      sheet => sheet.properties?.title === sheetName
    )
    if (!sheet) {
      throw new SheetNotFoundError(sheetName)
    }
    return sheet.properties?.sheetId ?? 0
  }

  getAuth(): AuthClient {
    return this.sheetService.getAuth()
  }
}
