import { InvalidWhereFilterError } from '@/errors/InvalidWhereFilter'
import { InvalidWhereKeyError } from '@/errors/InvalidWhereKey'
import whereFilters from '@/services/where/whereFilters'
import { SingleColumn } from '@/services/header/HeaderService.types'
import { WhereClause, WhereFilterKey } from '@/services/where/types/where.types'

export class WhereService<RecordType> {
  private readonly where: WhereClause<RecordType>
  private readonly columns: SingleColumn[]
  private readonly headerRow: number

  constructor(
    where: WhereClause<RecordType>,
    columns: SingleColumn[],
    headerRow = 1
  ) {
    this.where = where
    this.columns = [...columns]
    this.headerRow = headerRow
    this.validateKeys()
  }

  /**
   * Validates the keys in the `where` object to ensure they match the column headers.
   *
   * @throws {InvalidWhereKeyError} If any key in the `where` object does not match a column header.
   *
   * @private
   */
  private validateKeys(): void {
    const whereKeys = Object.keys(this.where) as (keyof RecordType)[]
    const columnHeaders = this.columns.map(col => col.header)
    whereKeys.forEach(key => {
      const keyAsString = String(key)
      if (!columnHeaders.includes(keyAsString)) {
        throw new InvalidWhereKeyError(keyAsString)
      }
    })
  }

  /**
   * Returns the 0-based sheet row indexes of the rows that satisfy the where
   * clause. `columns[n].values[i]` is the cell right below the header row plus
   * `i`, which is sheet row `headerRow + 1 + i`, i.e. index `headerRow + i`.
   */
  public matches(): number[] {
    const conditionKeys = Object.keys(this.where) as (keyof RecordType)[]
    if (conditionKeys.length === 0) {
      // Each column is trimmed independently by the API, so the longest one
      // tells how many rows there are. Rows with no value in any column
      // (e.g. left behind by a clear) are not records.
      const totalRows = Math.max(
        0,
        ...this.columns.map(column => column.values.length)
      )
      const rows: number[] = []
      for (let idx = 0; idx < totalRows; idx++) {
        const hasValue = this.columns.some(column => {
          const cell = column.values[idx]
          return cell !== undefined && cell !== null && cell !== ''
        })
        if (hasValue) {
          rows.push(idx + this.headerRow)
        }
      }
      return rows
    }

    let matchedIndices: Set<number> | null = null

    conditionKeys.forEach(key => {
      // We find out which column corresponds to this key
      const keyString = String(key)
      const column = this.columns.find(col => col.header === keyString)
      const condition = this.where[key]
      const currentMatched = new Set<number>()

      column?.values.forEach((rawCell, idx) => {
        // Empty cells may arrive as undefined; filters expect a string.
        const cell = rawCell ?? ''
        let isMatch = false
        if (typeof condition === 'string') {
          // Simple case: if it's a string, we use "equals"
          isMatch = whereFilters.equals(cell, condition)
        } else if (typeof condition === 'object' && condition !== null) {
          // If it's an object, we go through all filters (logical AND)
          isMatch = Object.keys(condition).every(filterKey => {
            if (!(filterKey in whereFilters)) {
              throw new InvalidWhereFilterError(filterKey)
            }
            const expectedValue = condition[
              filterKey as WhereFilterKey
            ] as string
            const filterFn = whereFilters[
              filterKey as keyof typeof whereFilters
            ] as (value: string, expected: string) => boolean
            return filterFn(cell, expectedValue)
          })
        }
        if (isMatch) {
          // Adjust the index with headerRow
          currentMatched.add(idx + this.headerRow)
        }
      })

      if (matchedIndices === null) {
        matchedIndices = currentMatched
      } else {
        matchedIndices = new Set(
          [...matchedIndices].filter(idx => currentMatched.has(idx))
        )
      }
    })

    return matchedIndices ? Array.from(matchedIndices) : []
  }
}
