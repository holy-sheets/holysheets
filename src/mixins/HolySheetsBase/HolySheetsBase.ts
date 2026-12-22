import { IHolySheets } from '@/mixins/IHolySheets'
import { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import { HeaderService } from '@/services/header/HeaderService'
import { RecordSchema } from '@/types/RecordSchema.types'
import { SheetsAdapterService } from '@/types/SheetsAdapterService'
import { GoogleSheetsAdapter } from '@/services/google-sheets/adapter/GoogleSheetsAdapter'
import { HeaderColumn } from '@/services/header/HeaderService.types'
import { CreatedSheet, CreateSheetOptions } from '@/types/CreateSheet.types'
import { InvalidHeaderError } from '@/errors/InvalidHeaderError'
import { DuplicatedHeaderError } from '@/errors/DuplicatedHeaderError'

export interface HolySheetsBaseOptions {
  headerRow?: number
}

export class HolySheetsBase<
  RecordType extends object
> implements IHolySheets<RecordType> {
  public sheets: SheetsAdapterService
  public sheet: string = ''
  public spreadsheetId: string = ''
  public headerRow: number = 1
  public schema?: RecordSchema<RecordType>
  protected headerService: HeaderService

  constructor(credentials: HolySheetsCredentials) {
    this.spreadsheetId = credentials.spreadsheetId
    this.sheets = new GoogleSheetsAdapter(credentials)
    this.headerService = HeaderService.getInstance(this.sheets)
  }

  public base(table: string, options: HolySheetsBaseOptions = {}): this {
    this.sheet = table
    if (options.headerRow !== undefined) {
      this.headerRow = options.headerRow
    }
    return this
  }

  public defineSchema(schema: RecordSchema<RecordType>): this {
    this.schema = schema
    return this
  }

  /**
   * Adds a sheet (tab) to the spreadsheet. With `headers`, the first row is
   * written in the same request, so the sheet is ready to be used as a table.
   *
   * The instance keeps pointing at the sheet it was on: call `base(name)` to
   * work with the new one.
   *
   * @throws {SheetAlreadyExistsError} If the spreadsheet has a sheet with that name.
   * @throws {InvalidHeaderError} If a header is empty.
   * @throws {DuplicatedHeaderError} If a header is repeated.
   */
  public async createSheet(
    name: string,
    options: CreateSheetOptions = {}
  ): Promise<CreatedSheet> {
    // The same rules getHeaders() applies when it reads a header row, so a
    // sheet created here can always be read back.
    const headers = (options.headers ?? []).map(header => header.trim())
    const seen = new Set<string>()
    for (const header of headers) {
      if (header === '') {
        throw new InvalidHeaderError(name)
      }
      if (seen.has(header)) {
        throw new DuplicatedHeaderError(name, header)
      }
      seen.add(header)
    }

    const properties = await this.sheets.addSheet({
      title: name,
      headers,
      index: options.index,
      rowCount: options.rowCount,
      columnCount: options.columnCount
    })
    this.headerService.clearCache(this.spreadsheetId, name)

    return {
      sheetId: properties.sheetId ?? 0,
      title: properties.title ?? name,
      index: properties.index ?? 0,
      rowCount: properties.gridProperties?.rowCount ?? 0,
      columnCount: properties.gridProperties?.columnCount ?? 0,
      headers
    }
  }

  public async getHeaders(): Promise<HeaderColumn[]> {
    return this.headerService.getHeaders(
      this.spreadsheetId,
      this.sheet,
      this.headerRow
    )
  }
}
