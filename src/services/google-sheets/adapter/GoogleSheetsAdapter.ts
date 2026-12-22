import { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import { AuthClient } from '@/services/google-sheets/types/credentials.type'
import {
  AddSheetParams,
  SheetsAdapterService
} from '@/types/SheetsAdapterService'
import { google, sheets_v4 } from 'googleapis'
import { IGoogleSheetsService } from '../IGoogleSheetsService'
import { GoogleSheetsService } from '../GoogleSheetsService'
import {
  getSingleColumnNotation,
  getSingleRowNotation
} from '../helpers/notation'
import { SheetNotFoundError } from '@/errors/SheetNotFoundError'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'

// Sheet IDs are non-negative 32-bit integers.
const MAX_SHEET_ID = 2 ** 31 - 1
// Columns of a sheet created without an explicit grid size.
const DEFAULT_COLUMN_COUNT = 26

// Google compares sheet titles without regard to case.
function sameTitle(a: string | null | undefined, b: string): boolean {
  return a?.toLowerCase() === b.toLowerCase()
}

function isBadRequest(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { status?: unknown }).status === 400
  )
}

function pickSheetId(used: Set<number>): number {
  let sheetId: number
  do {
    sheetId = Math.floor(Math.random() * MAX_SHEET_ID) + 1
  } while (used.has(sheetId))
  return sheetId
}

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

  async addSheet({
    title,
    headers = [],
    index,
    rowCount,
    columnCount
  }: AddSheetParams): Promise<sheets_v4.Schema$SheetProperties> {
    const spreadsheet = await this.getSpreadsheet()
    const existing = (spreadsheet.sheets ?? []).map(sheet => sheet.properties)

    if (existing.some(sheet => sameTitle(sheet?.title, title))) {
      throw new SheetAlreadyExistsError(title)
    }

    // Choosing the ID here lets the header row be written in the same
    // request that creates the sheet.
    const sheetId = pickSheetId(
      new Set(existing.map(sheet => sheet?.sheetId ?? 0))
    )

    const gridProperties: sheets_v4.Schema$GridProperties = {}
    if (rowCount !== undefined) {
      gridProperties.rowCount = rowCount
    }
    if (columnCount !== undefined || headers.length > DEFAULT_COLUMN_COUNT) {
      gridProperties.columnCount = Math.max(columnCount ?? 0, headers.length)
    }

    const properties: sheets_v4.Schema$SheetProperties = { sheetId, title }
    if (index !== undefined) {
      properties.index = index
    }
    if (Object.keys(gridProperties).length > 0) {
      properties.gridProperties = gridProperties
    }

    const requests: sheets_v4.Schema$Request[] = [{ addSheet: { properties } }]
    if (headers.length > 0) {
      requests.push({
        updateCells: {
          start: { sheetId, rowIndex: 0, columnIndex: 0 },
          rows: [
            {
              // stringValue keeps a header such as "2024" or "=total" as text.
              values: headers.map(header => ({
                userEnteredValue: { stringValue: header }
              }))
            }
          ],
          fields: 'userEnteredValue'
        }
      })
    }

    try {
      const response = await this.sheets.spreadsheets.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: { requests }
      })
      return response.data.replies?.[0]?.addSheet?.properties ?? properties
    } catch (error: unknown) {
      // The request can be refused because another writer created the sheet
      // after the check above. Google words that error in the spreadsheet's
      // language, so look at the spreadsheet again instead of at the message.
      if (isBadRequest(error) && (await this.hasSheet(title))) {
        throw new SheetAlreadyExistsError(title)
      }
      throw error
    }
  }

  private async hasSheet(title: string): Promise<boolean> {
    try {
      const spreadsheet = await this.getSpreadsheet()
      return (spreadsheet.sheets ?? []).some(sheet =>
        sameTitle(sheet.properties?.title, title)
      )
    } catch {
      return false
    }
  }

  getAuth(): AuthClient {
    return this.sheetService.getAuth()
  }
}
