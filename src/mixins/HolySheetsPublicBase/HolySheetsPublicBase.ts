import { IHolySheetsPublic } from '@/mixins/IHolySheetsPublic'
import { RecordSchema } from '@/types/RecordSchema.types'
import { HeaderColumn } from '@/services/header/HeaderService.types'
import {
  parseVisualizationResponse,
  buildGvizUrl
} from '@/services/visualization/VisualizationQueryService'
import { SheetNotFoundError } from '@/errors/SheetNotFoundError'

export interface HolySheetsPublicCredentials {
  spreadsheetId: string
}

export interface HolySheetsPublicBaseOptions {
  headerRow?: number
  skipSheetValidation?: boolean
}

export class HolySheetsPublicBase<
  RecordType extends object
> implements IHolySheetsPublic<RecordType> {
  public sheet: string = ''
  public spreadsheetId: string
  public headerRow: number = 1
  public skipSheetValidation: boolean = false
  public schema?: RecordSchema<RecordType>
  private readonly cachedHeaders: Map<string, HeaderColumn[]> = new Map()
  private cachedSheetNames: Set<string> | null = null

  constructor(credentials: HolySheetsPublicCredentials) {
    this.spreadsheetId = credentials.spreadsheetId
  }

  public base(table: string, options: HolySheetsPublicBaseOptions = {}): this {
    this.sheet = table
    if (options.headerRow !== undefined) {
      this.headerRow = options.headerRow
    }
    if (options.skipSheetValidation !== undefined) {
      this.skipSheetValidation = options.skipSheetValidation
    }
    return this
  }

  public defineSchema(schema: RecordSchema<RecordType>): this {
    this.schema = schema
    return this
  }

  private buildHtmlViewUrl(): string {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(this.spreadsheetId)}/htmlview`
  }

  /**
   * Decodes the escape sequences of a JavaScript string literal.
   *
   * It has to be a single pass: decoding one kind of escape after another
   * reads the tail of an escaped backslash as the start of a new escape
   * (`\\n` is a backslash followed by "n", not a line break). The page also
   * uses `\xHH`, e.g. `\x3d` for "=".
   */
  private decodeEscapedString(value: string): string {
    const simpleEscapes: Record<string, string> = {
      n: '\n',
      r: '\r',
      t: '\t',
      b: '\b',
      f: '\f',
      v: '\v'
    }
    return value
      .replace(
        /\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|[\s\S])/g,
        (_, sequence: string) => {
          if (sequence.length > 1) {
            return String.fromCharCode(Number.parseInt(sequence.slice(1), 16))
          }
          return simpleEscapes[sequence] ?? sequence
        }
      )
      .trim()
  }

  /**
   * Decodes HTML character references, also in a single pass so that the
   * output of one replacement is never decoded again (`&amp;lt;` is the text
   * "&lt;", not "<").
   */
  private decodeHtmlEntities(value: string): string {
    const namedEntities: Record<string, string> = {
      amp: '&',
      lt: '<',
      gt: '>',
      quot: '"',
      apos: "'",
      nbsp: '\u00a0'
    }
    return value
      .replace(
        /&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
        (match, entity: string) => {
          if (entity.startsWith('#')) {
            const isHex = entity[1] === 'x' || entity[1] === 'X'
            const codePoint = Number.parseInt(
              entity.slice(isHex ? 2 : 1),
              isHex ? 16 : 10
            )
            return codePoint > 0 && codePoint <= 0x10ffff
              ? String.fromCodePoint(codePoint)
              : match
          }
          return namedEntities[entity] ?? match
        }
      )
      .trim()
  }

  private readQuotedString(
    source: string,
    quoteStart: number
  ): { value: string; endIndex: number } | null {
    const quote = source[quoteStart]
    if (quote !== '"' && quote !== "'") {
      return null
    }

    let cursor = quoteStart + 1
    let raw = ''

    while (cursor < source.length) {
      const current = source[cursor]
      if (current === '\\') {
        if (cursor + 1 < source.length) {
          raw += source.slice(cursor, cursor + 2)
          cursor += 2
          continue
        }
        raw += current
        cursor += 1
        continue
      }
      if (current === quote) {
        return { value: raw, endIndex: cursor + 1 }
      }
      raw += current
      cursor += 1
    }

    return null
  }

  private addSheetName(target: Set<string>, name: string): void {
    if (name.length > 0) {
      target.add(name)
    }
  }

  private extractSheetNamesFromItemsPushBlocks(html: string): Set<string> {
    const names = new Set<string>()
    const itemRegex = /items\.push\(\{[\s\S]*?\}\)/gi
    let itemMatch: RegExpExecArray | null = null
    while ((itemMatch = itemRegex.exec(html)) !== null) {
      const block = itemMatch[0]
      const namePropRegex = /\bname\b\s*:\s*/gi
      const propMatch = namePropRegex.exec(block)
      if (!propMatch) {
        continue
      }
      let cursor = namePropRegex.lastIndex
      while (cursor < block.length && /\s/.test(block[cursor])) {
        cursor += 1
      }
      const parsed = this.readQuotedString(block, cursor)
      if (!parsed) {
        continue
      }
      // The name is a JavaScript string literal. Its HTML-decoded form is
      // accepted as well, in case the page ever escapes it both ways.
      const name = this.decodeEscapedString(parsed.value)
      this.addSheetName(names, name)
      this.addSheetName(names, this.decodeHtmlEntities(name))
    }
    return names
  }

  private extractSheetNamesFromAnchorTabs(html: string): Set<string> {
    const names = new Set<string>()
    const tabAnchorRegex =
      /<a\b[^>]*href="[^"]*gid=-?\d+[^"]*"[^>]*>([\s\S]*?)<\/a>/gi
    let tabMatch: RegExpExecArray | null = null
    while ((tabMatch = tabAnchorRegex.exec(html)) !== null) {
      const text = tabMatch[1]
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      this.addSheetName(names, this.decodeHtmlEntities(text))
    }
    return names
  }

  private extractSheetNamesFromHtmlView(html: string): Set<string> {
    const names = this.extractSheetNamesFromItemsPushBlocks(html)
    for (const name of this.extractSheetNamesFromAnchorTabs(html)) {
      names.add(name)
    }
    return names
  }

  private async getPublicSheetNames(): Promise<Set<string>> {
    if (this.cachedSheetNames) {
      return this.cachedSheetNames
    }

    const response = await fetch(this.buildHtmlViewUrl())
    if (!response.ok) {
      throw new Error(
        `Failed to validate sheet name: ${response.status} ${response.statusText}`
      )
    }

    const html = await response.text()
    const names = this.extractSheetNamesFromHtmlView(html)

    if (names.size === 0) {
      throw new Error(
        'Failed to validate sheet name: no worksheet tabs found in public page.'
      )
    }

    this.cachedSheetNames = names
    return names
  }

  private async validateSheetExists(): Promise<void> {
    const sheetNames = await this.getPublicSheetNames()
    if (!sheetNames.has(this.sheet)) {
      throw new SheetNotFoundError(this.sheet)
    }
  }

  public async getHeaders(): Promise<HeaderColumn[]> {
    const cacheKey = `${this.spreadsheetId}:${this.sheet}:${this.headerRow}`
    const cached = this.cachedHeaders.get(cacheKey)
    if (cached) {
      return cached
    }

    if (!this.skipSheetValidation) {
      await this.validateSheetExists()
    }

    const fullUrl = buildGvizUrl(
      this.spreadsheetId,
      this.sheet,
      'SELECT * LIMIT 0',
      this.headerRow
    )

    const response = await fetch(fullUrl)
    if (!response.ok) {
      throw new Error(
        `Failed to fetch headers: ${response.status} ${response.statusText}`
      )
    }
    const body = await response.text()
    const parsed = parseVisualizationResponse(body)

    if (parsed.status === 'error') {
      const msg = parsed.errors?.map(e => e.detailed_message).join('; ')
      throw new Error(`Visualization API error: ${msg || 'unknown error'}`)
    }

    const headers: HeaderColumn[] = parsed.table.cols.map((col, index) => ({
      header: col.label,
      column: index,
      // Filters run server-side and literals must match the column type.
      type: col.type
    }))

    this.cachedHeaders.set(cacheKey, headers)
    return headers
  }
}
