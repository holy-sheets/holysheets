import { WhereClause, WhereCondition } from '@/services/where/types/where.types'
import { HeaderColumn } from '@/services/header/HeaderService.types'
import { InvalidWhereValueError } from '@/errors/InvalidWhereValueError'
import { InvalidWhereKeyError } from '@/errors/InvalidWhereKey'

function indexToColumnLetter(index: number): string {
  let column = ''
  let remaining = index
  while (remaining >= 0) {
    const remainder = remaining % 26
    column = String.fromCharCode(65 + remainder) + column
    remaining = Math.floor(remaining / 26) - 1
    if (remaining < 0) break
  }
  return column
}

/**
 * Builds a string literal for the Visualization query language.
 *
 * The language has no escape character: a literal simply ends at the next
 * matching quote, and a backslash is an ordinary character. The only way to
 * embed a quote is to delimit the literal with the other kind.
 */
function toStringLiteral(value: unknown): string {
  const text = String(value)
  if (!text.includes("'")) {
    return `'${text}'`
  }
  if (!text.includes('"')) {
    return `"${text}"`
  }
  throw new InvalidWhereValueError(
    `The where value ${JSON.stringify(text)} contains both single and double quotes, which public mode cannot express in a query.`
  )
}

/**
 * Builds a number literal, or returns null when the value is not a finite
 * number. The value is re-serialized from the parsed number, so nothing the
 * caller typed reaches the query verbatim.
 */
function toNumberLiteral(value: unknown): string | null {
  let parsed: number
  if (typeof value === 'number') {
    parsed = value
  } else if (typeof value === 'string' && value.trim() !== '') {
    parsed = Number(value)
  } else {
    return null
  }
  if (!Number.isFinite(parsed)) {
    return null
  }
  const text = String(parsed)
  // Exponent notation (1e21, 1e-7) is a parse error in the query language.
  return /e/i.test(text)
    ? parsed.toLocaleString('en-US', {
        useGrouping: false,
        maximumFractionDigits: 20
      })
    : text
}

function toBooleanLiteral(value: unknown): string | null {
  const text = String(value).trim().toLowerCase()
  return text === 'true' || text === 'false' ? text : null
}

/**
 * Builds the literal used by equality filters. Number and boolean columns
 * only ever match literals of their own type: `A = '25'` returns no rows for
 * a number column, `A = 25` does.
 */
function toEqualityLiteral(value: unknown, columnType?: string): string {
  if (columnType === 'number') {
    return toNumberLiteral(value) ?? toStringLiteral(value)
  }
  if (columnType === 'boolean') {
    return toBooleanLiteral(value) ?? toStringLiteral(value)
  }
  return toStringLiteral(value)
}

function toComparisonLiteral(operator: string, value: unknown): string {
  const literal = toNumberLiteral(value)
  if (literal === null) {
    throw new InvalidWhereValueError(
      `The where filter "${operator}" requires a numeric value. Received ${JSON.stringify(value)}.`
    )
  }
  return literal
}

function toList(operator: string, value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new InvalidWhereValueError(
      `The where filter "${operator}" requires a non-empty array of values.`
    )
  }
  return value
}

/**
 * `matches` anchors the pattern to the whole cell and is case-sensitive.
 * Authenticated mode searches anywhere in the cell, ignoring case; wrap the
 * pattern so both modes agree.
 */
function toSearchLiteral(value: unknown): string {
  return toStringLiteral(`(?is).*(?:${String(value)}).*`)
}

function buildCondition(
  column: string,
  filter: WhereCondition | string,
  columnType?: string
): string {
  if (typeof filter !== 'object' || filter === null) {
    return `${column} = ${toEqualityLiteral(filter, columnType)}`
  }

  const parts: string[] = []

  if (filter.equals !== undefined) {
    parts.push(`${column} = ${toEqualityLiteral(filter.equals, columnType)}`)
  }
  if (filter.not !== undefined) {
    parts.push(`${column} != ${toEqualityLiteral(filter.not, columnType)}`)
  }
  if (filter.in !== undefined) {
    const values = toList('in', filter.in)
      .map(value => `${column} = ${toEqualityLiteral(value, columnType)}`)
      .join(' OR ')
    parts.push(`(${values})`)
  }
  if (filter.notIn !== undefined) {
    const values = toList('notIn', filter.notIn)
      .map(value => `${column} != ${toEqualityLiteral(value, columnType)}`)
      .join(' AND ')
    parts.push(`(${values})`)
  }
  if (filter.lt !== undefined) {
    parts.push(`${column} < ${toComparisonLiteral('lt', filter.lt)}`)
  }
  if (filter.lte !== undefined) {
    parts.push(`${column} <= ${toComparisonLiteral('lte', filter.lte)}`)
  }
  if (filter.gt !== undefined) {
    parts.push(`${column} > ${toComparisonLiteral('gt', filter.gt)}`)
  }
  if (filter.gte !== undefined) {
    parts.push(`${column} >= ${toComparisonLiteral('gte', filter.gte)}`)
  }
  if (filter.contains !== undefined) {
    parts.push(`${column} contains ${toStringLiteral(filter.contains)}`)
  }
  if (filter.startsWith !== undefined) {
    parts.push(`${column} starts with ${toStringLiteral(filter.startsWith)}`)
  }
  if (filter.endsWith !== undefined) {
    parts.push(`${column} ends with ${toStringLiteral(filter.endsWith)}`)
  }
  if (filter.search !== undefined) {
    parts.push(`${column} matches ${toSearchLiteral(filter.search)}`)
  }

  return parts.join(' AND ')
}

export class VisualizationQueryBuilder<RecordType> {
  private readonly where: WhereClause<RecordType>
  private readonly headers: HeaderColumn[]

  constructor(where: WhereClause<RecordType>, headers: HeaderColumn[]) {
    this.where = where
    this.headers = headers
  }

  public build(): string {
    const whereClause = this.buildWhereClause()
    if (whereClause) {
      return `SELECT * WHERE ${whereClause}`
    }
    return 'SELECT *'
  }

  private buildWhereClause(): string {
    const keys = Object.keys(this.where) as (keyof RecordType)[]
    if (keys.length === 0) {
      return ''
    }

    const conditions = keys.map(key => {
      const header = this.headers.find(h => h.header === String(key))
      if (!header) {
        // Dropping the condition would return every row, as if the caller
        // had not filtered at all.
        throw new InvalidWhereKeyError(String(key))
      }
      const columnLetter = indexToColumnLetter(header.column)
      const filter = this.where[key] as WhereCondition | string
      return buildCondition(columnLetter, filter, header.type)
    })

    return conditions.filter(c => c.length > 0).join(' AND ')
  }
}
