import { parseRecords } from '@/helpers/parseRecords'
import { TemplateOperation } from '@/operations/TemplateOperation'
import {
  OperationParams,
  OperationConfigs,
  OperationGuards,
  UpdateOperationOptions
} from '@/operations/types/BaseOperation.types'

/**
 * Serializes a value the same way an insert does (see RecordAdapter), so a
 * cell holds the same text whether the row was inserted or updated. A plain
 * String(date) would write "Tue Dec 22 2026 ..." in the local time zone.
 */
function toCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return ''
  }
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (typeof value === 'boolean') {
    return value ? 'TRUE' : 'FALSE'
  }
  return String(value)
}

export class UpdateOperation<
  RecordType extends object
> extends TemplateOperation<RecordType> {
  private readonly data: Partial<RecordType>

  constructor(
    params: OperationParams<RecordType>,
    options: UpdateOperationOptions<RecordType>,
    configs: OperationConfigs,
    guards: OperationGuards = {}
  ) {
    super(params, options, configs, guards)
    this.data = options.data
  }

  protected async performMainAction(rows: number[]): Promise<RecordType[]> {
    const offsetRows = this.toRowNumbers(rows)

    // Fetch current row data
    const currentRows = await this.sheets.getMultipleRows(
      this.sheet,
      offsetRows
    )

    // Apply updates directly on the raw row arrays to avoid
    // toRecord/fromRecord round-trip issues with schema aliases
    const updatedRows = currentRows.map(row => {
      const updated = [...row]
      const dataEntries = Object.entries(this.data as Record<string, unknown>)
      for (const [key, value] of dataEntries) {
        const colIdx = this.headers.findIndex(h => h.header === key)
        if (colIdx !== -1) {
          while (updated.length <= colIdx) updated.push('')
          updated[colIdx] = toCellValue(value)
        }
      }
      return updated
    })

    // Write updated rows back to the sheet
    await this.sheets.updateMultipleRows(this.sheet, offsetRows, updatedRows)

    return parseRecords<RecordType>(
      updatedRows,
      this.headers,
      this.schema || []
    )
  }
}
