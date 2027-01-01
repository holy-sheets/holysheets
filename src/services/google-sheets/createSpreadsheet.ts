import { google, sheets_v4 } from 'googleapis'

import { ErrorCodes } from '@/errors/ErrorCodes'
import { HolySheetsError } from '@/errors/HolySheetsError'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'
import { normalizeHeaders } from '@/services/header/normalizeHeaders'
import type {
  CreatedSpreadsheet,
  CreateSpreadsheetOptions
} from '@/types/CreateSpreadsheet.types'

/** Columns in the grid of a sheet that is created without a size. */
const DEFAULT_COLUMN_COUNT = 26

/**
 * Creates a spreadsheet file. The sheets and their header rows go in the
 * same request as the file, so a failure never leaves a half-made
 * spreadsheet behind.
 *
 * @throws {SheetAlreadyExistsError} If two sheets have the same name. Google
 * compares names without regard to case, and so does this check.
 * @throws {InvalidHeaderError} If a header is empty.
 * @throws {DuplicatedHeaderError} If a sheet repeats a header.
 * @throws {HolySheetsError} If Google answers without the ID of the new
 * spreadsheet.
 */
export async function createSpreadsheet(
  options: CreateSpreadsheetOptions,
  api: sheets_v4.Sheets = google.sheets({ version: 'v4', auth: options.auth })
): Promise<CreatedSpreadsheet> {
  const names = new Set<string>()
  const sheets = (options.sheets ?? []).map(sheet => {
    const key = sheet.name.toLowerCase()
    if (names.has(key)) {
      throw new SheetAlreadyExistsError(sheet.name)
    }
    names.add(key)
    return { ...sheet, headers: normalizeHeaders(sheet.name, sheet.headers) }
  })

  const requestBody: sheets_v4.Schema$Spreadsheet = {
    properties: {
      title: options.title,
      ...(options.locale !== undefined && { locale: options.locale }),
      ...(options.timeZone !== undefined && { timeZone: options.timeZone })
    }
  }
  if (sheets.length > 0) {
    requestBody.sheets = sheets.map(sheet => {
      const properties: sheets_v4.Schema$SheetProperties = {
        title: sheet.name
      }
      // The header row has to fit: a grid is never left narrower than it,
      // whether the width was asked for or is the default.
      const columnCount =
        sheet.columnCount !== undefined ||
        sheet.headers.length > DEFAULT_COLUMN_COUNT
          ? Math.max(sheet.columnCount ?? 0, sheet.headers.length)
          : undefined
      if (sheet.rowCount !== undefined || columnCount !== undefined) {
        properties.gridProperties = {
          ...(sheet.rowCount !== undefined && { rowCount: sheet.rowCount }),
          ...(columnCount !== undefined && { columnCount })
        }
      }
      if (sheet.headers.length === 0) {
        return { properties }
      }
      return {
        properties,
        data: [
          {
            startRow: 0,
            startColumn: 0,
            rowData: [
              {
                // Text, whatever the header looks like: "2024" and "=1+1"
                // are column names here, not a number and a formula.
                values: sheet.headers.map(header => ({
                  userEnteredValue: { stringValue: header }
                }))
              }
            ]
          }
        ]
      }
    })
  }

  const { data } = await api.spreadsheets.create({
    requestBody,
    fields: 'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties'
  })

  // Without its ID the spreadsheet cannot be opened again: say so now, not
  // at the first read that fails.
  if (!data.spreadsheetId) {
    throw new HolySheetsError(
      'Google did not return the ID of the spreadsheet it was asked to create.',
      ErrorCodes.UNKNOWN_ERROR
    )
  }

  return {
    spreadsheetId: data.spreadsheetId,
    url: data.spreadsheetUrl ?? '',
    title: data.properties?.title ?? options.title,
    sheets: (data.sheets ?? []).map((sheet, index) => ({
      sheetId: sheet.properties?.sheetId ?? 0,
      title: sheet.properties?.title ?? sheets[index]?.name ?? '',
      index: sheet.properties?.index ?? index,
      rowCount: sheet.properties?.gridProperties?.rowCount ?? 0,
      columnCount: sheet.properties?.gridProperties?.columnCount ?? 0,
      headers: sheets[index]?.headers ?? []
    }))
  }
}
