import {
  OperationParams,
  OperationConfigs,
  OperationGuards,
  OperationOptionsWithSlice
} from '@/operations/types/BaseOperation.types'
import { BaseOperation } from '@/operations/BaseOperation'
import {
  HeaderColumn,
  SingleColumn
} from '@/services/header/HeaderService.types'
import { FetchingColumnsError } from '@/errors/FetchingColumnsError'
import { WhereService } from '@/services/where/WhereService'
import { InvalidWhereKeyError } from '@/errors/InvalidWhereKey'
import { RecordNotFoundError } from '@/errors/RecordNotFoundError'
import { MultipleRecordsFoundForUniqueError } from '@/errors/MultipleRecordsFoundForUniqueError'

export abstract class TemplateOperation<
  RecordType extends object
> extends BaseOperation<RecordType> {
  constructor(
    params: OperationParams<RecordType>,
    options: OperationOptionsWithSlice<RecordType>,
    configs: OperationConfigs,
    protected readonly guards: OperationGuards = {}
  ) {
    super(params, options, configs)
  }

  public async executeOperation(): Promise<RecordType[]> {
    this.validate()
    await this.prepareHeaders()
    const headerColumns = this.filterColumnsByWhere()
    const columnsValues = await this.retrieveColumnsValues(headerColumns)
    const rows = this.retrieveFilteredRows(columnsValues).slice(...this.slice)
    this.assertGuards(rows)
    const records = await this.performMainAction(rows)
    return this.processRecords(records)
  }

  /**
   * Runs before the main action, so a failed guard leaves the sheet untouched.
   */
  private assertGuards(rows: number[]): void {
    if (this.guards.throwRecordNotFoundError && rows.length === 0) {
      throw new RecordNotFoundError()
    }
    if (
      this.guards.throwMultipleRecordsFoundForUniqueError &&
      rows.length > 1
    ) {
      throw new MultipleRecordsFoundForUniqueError()
    }
  }

  /**
   * @param rows - 0-based sheet row indexes, as returned by WhereService.
   */
  protected abstract performMainAction(rows: number[]): Promise<RecordType[]>

  /**
   * Converts the 0-based sheet row indexes produced by WhereService into the
   * 1-based row numbers used by A1 notation. The header row offset is already
   * part of the indexes, so it must not be added a second time here.
   */
  protected toRowNumbers(rows: number[]): number[] {
    return rows.map(row => row + 1)
  }

  private retrieveFilteredRows(columns: SingleColumn[]): number[] {
    const whereService = new WhereService(
      this.options.where || {},
      columns,
      this.headerRow
    )
    return whereService.matches()
  }

  private filterColumnsByWhere(): HeaderColumn[] {
    const where = this.options.where || {}
    const whereKeys =
      Object.keys(where).length > 0
        ? Object.keys(where)
        : this.headers.map(h => h.header)

    const validWhereKeys = this.headers.filter(header =>
      whereKeys.includes(header.header)
    )

    whereKeys.forEach(whereKey => {
      if (!validWhereKeys.find(header => header.header === whereKey)) {
        throw new InvalidWhereKeyError(whereKey)
      }
    })

    return validWhereKeys.map(header => ({
      header: header.header,
      column: this.headers.findIndex(h => h.header === header.header)
    }))
  }

  private async retrieveColumnsValues(
    userColumns: HeaderColumn[]
  ): Promise<SingleColumn[]> {
    const columns = userColumns.length > 0 ? userColumns : this.headers

    try {
      const columnsToFetch = columns.map(c => c.column)
      const values = await this.sheets.getMultipleColumns(
        this.sheet,
        columnsToFetch,
        this.headerRow
      )
      return columns.map((column, idx) => ({
        header: column.header,
        values: values[idx]
      }))
    } catch {
      throw new FetchingColumnsError(this.sheet)
    }
  }
}
