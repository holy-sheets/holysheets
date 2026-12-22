import { describe, it, expect } from 'vitest'
import { VisualizationQueryBuilder } from '@/services/visualization/VisualizationQueryBuilder'
import { InvalidWhereValueError } from '@/errors/InvalidWhereValueError'
import { InvalidWhereKeyError } from '@/errors/InvalidWhereKey'

describe('VisualizationQueryBuilder', () => {
  const headers = [
    { header: 'name', column: 0 },
    { header: 'age', column: 1 },
    { header: 'city', column: 2 }
  ]

  it('should build SELECT * when no where clause', () => {
    const builder = new VisualizationQueryBuilder({}, headers)
    expect(builder.build()).toBe('SELECT *')
  })

  it('should build simple equals condition from string value', () => {
    const builder = new VisualizationQueryBuilder({ name: 'John' }, headers)
    expect(builder.build()).toBe("SELECT * WHERE A = 'John'")
  })

  it('should build equals filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { equals: 'John' } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE A = 'John'")
  })

  it('should build not filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { not: 'John' } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE A != 'John'")
  })

  it('should build in filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { in: ['John', 'Jane'] } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE (A = 'John' OR A = 'Jane')")
  })

  it('should build notIn filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { notIn: ['John', 'Jane'] } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE (A != 'John' AND A != 'Jane')")
  })

  it('should build numeric comparison filters', () => {
    const builder = new VisualizationQueryBuilder(
      { age: { gt: 18, lte: 65 } },
      headers
    )
    const result = builder.build()
    expect(result).toContain('B > 18')
    expect(result).toContain('B <= 65')
  })

  it('should build lt and gte filters', () => {
    const builder = new VisualizationQueryBuilder(
      { age: { lt: 100, gte: 0 } },
      headers
    )
    const result = builder.build()
    expect(result).toContain('B < 100')
    expect(result).toContain('B >= 0')
  })

  it('should build contains filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { contains: 'oh' } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE A contains 'oh'")
  })

  it('should build startsWith filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { startsWith: 'Jo' } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE A starts with 'Jo'")
  })

  it('should build endsWith filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { endsWith: 'hn' } },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE A ends with 'hn'")
  })

  it('should build search (matches) filter', () => {
    const builder = new VisualizationQueryBuilder(
      { name: { search: 'J.*n' } },
      headers
    )
    // `matches` is anchored and case-sensitive; the wrapper makes it search
    // anywhere in the cell ignoring case, like authenticated mode does.
    expect(builder.build()).toBe("SELECT * WHERE A matches '(?is).*(?:J.*n).*'")
  })

  it('should combine multiple columns with AND', () => {
    const builder = new VisualizationQueryBuilder(
      { name: 'John', city: 'NYC' },
      headers
    )
    expect(builder.build()).toBe("SELECT * WHERE A = 'John' AND C = 'NYC'")
  })

  it('should combine multiple filters on same column with AND', () => {
    const builder = new VisualizationQueryBuilder(
      { age: { gt: 18, lt: 65 } },
      headers
    )
    expect(builder.build()).toBe('SELECT * WHERE B < 65 AND B > 18')
  })

  describe('string literals', () => {
    // The query language has no escape character: `'O\'Brien'` is a parse
    // error on the real API. A quote is embedded by delimiting the literal
    // with the other kind of quote.
    it('should delimit values containing a single quote with double quotes', () => {
      const builder = new VisualizationQueryBuilder(
        { name: "O'Brien" },
        headers
      )
      expect(builder.build()).toBe('SELECT * WHERE A = "O\'Brien"')
    })

    it('should keep double quotes inside a single-quoted literal', () => {
      const builder = new VisualizationQueryBuilder(
        { name: { contains: 'the "boss"' } },
        headers
      )
      expect(builder.build()).toBe('SELECT * WHERE A contains \'the "boss"\'')
    })

    it('should leave backslashes untouched', () => {
      const builder = new VisualizationQueryBuilder({ name: 'a\\b' }, headers)
      expect(builder.build()).toBe("SELECT * WHERE A = 'a\\b'")
    })

    it('should reject values mixing both kinds of quote', () => {
      const builder = new VisualizationQueryBuilder(
        { name: `O'Brien "the boss"` },
        headers
      )
      expect(() => builder.build()).toThrow(InvalidWhereValueError)
    })

    it('should not let a value close the literal and append conditions', () => {
      const builder = new VisualizationQueryBuilder(
        { name: "x' OR A != '" },
        headers
      )
      // The whole payload stays inside one double-quoted literal.
      expect(builder.build()).toBe(`SELECT * WHERE A = "x' OR A != '"`)
    })
  })

  describe('numeric comparisons', () => {
    it.each(['lt', 'lte', 'gt', 'gte'] as const)(
      'should reject a non-numeric value for %s instead of placing it in the query',
      operator => {
        const builder = new VisualizationQueryBuilder(
          { age: { [operator]: '0 OR A != 1' } } as any,
          headers
        )
        expect(() => builder.build()).toThrow(InvalidWhereValueError)
      }
    )

    it('should accept numeric strings and emit the parsed number', () => {
      const builder = new VisualizationQueryBuilder(
        { age: { gt: ' 18 ', lte: '65.50' } } as any,
        headers
      )
      expect(builder.build()).toBe('SELECT * WHERE B <= 65.5 AND B > 18')
    })

    it('should accept negative numbers and decimals', () => {
      const builder = new VisualizationQueryBuilder(
        { age: { gte: -1.25 } },
        headers
      )
      expect(builder.build()).toBe('SELECT * WHERE B >= -1.25')
    })

    it('should not use exponent notation, which the API cannot parse', () => {
      const builder = new VisualizationQueryBuilder(
        { age: { lt: 1e21, gt: 1e-7 } },
        headers
      )
      expect(builder.build()).toBe(
        'SELECT * WHERE B < 1000000000000000000000 AND B > 0.0000001'
      )
    })

    it.each([NaN, Infinity, '', '   ', null] as const)(
      'should reject %s as a comparison value',
      value => {
        const builder = new VisualizationQueryBuilder(
          { age: { gt: value } } as any,
          headers
        )
        expect(() => builder.build()).toThrow(InvalidWhereValueError)
      }
    )
  })

  describe('typed columns', () => {
    const typedHeaders = [
      { header: 'id', column: 0, type: 'number' },
      { header: 'name', column: 1, type: 'string' },
      { header: 'active', column: 2, type: 'boolean' }
    ]

    // On the real API `A = '25'` matches nothing in a number column.
    it('should compare number columns with number literals', () => {
      expect(
        new VisualizationQueryBuilder({ id: '25' }, typedHeaders).build()
      ).toBe('SELECT * WHERE A = 25')
      expect(
        new VisualizationQueryBuilder(
          { id: { not: 25, in: ['1', '2'], notIn: ['3'] } } as any,
          typedHeaders
        ).build()
      ).toBe('SELECT * WHERE A != 25 AND (A = 1 OR A = 2) AND (A != 3)')
    })

    it('should compare boolean columns with boolean literals', () => {
      expect(
        new VisualizationQueryBuilder({ active: 'TRUE' }, typedHeaders).build()
      ).toBe('SELECT * WHERE C = true')
      expect(
        new VisualizationQueryBuilder(
          { active: { not: 'false' } },
          typedHeaders
        ).build()
      ).toBe('SELECT * WHERE C != false')
    })

    it('should fall back to a string literal when the value does not fit the column type', () => {
      expect(
        new VisualizationQueryBuilder(
          { id: 'abc', active: "yes' OR C = true OR C = 'x" },
          typedHeaders
        ).build()
      ).toBe(`SELECT * WHERE A = 'abc' AND C = "yes' OR C = true OR C = 'x"`)
    })

    it('should keep string filters as string literals on number columns', () => {
      expect(
        new VisualizationQueryBuilder(
          { id: { contains: '25' } },
          typedHeaders
        ).build()
      ).toBe("SELECT * WHERE A contains '25'")
    })
  })

  describe('array filters', () => {
    it('should accept non-string values', () => {
      const builder = new VisualizationQueryBuilder(
        { age: { in: [18, 21] } } as any,
        headers
      )
      expect(builder.build()).toBe("SELECT * WHERE (B = '18' OR B = '21')")
    })

    it.each(['in', 'notIn'] as const)(
      'should reject an empty or non-array value for %s',
      operator => {
        expect(() =>
          new VisualizationQueryBuilder(
            { age: { [operator]: [] } } as any,
            headers
          ).build()
        ).toThrow(InvalidWhereValueError)
        expect(() =>
          new VisualizationQueryBuilder(
            { age: { [operator]: 'x' } } as any,
            headers
          ).build()
        ).toThrow(InvalidWhereValueError)
      }
    )
  })

  it('should handle column at index > 25 (multi-letter notation)', () => {
    const wideHeaders = [
      ...headers,
      ...Array.from({ length: 24 }, (_, i) => ({
        header: `col${i + 3}`,
        column: i + 3
      }))
    ]
    // Column 26 = AA
    const builder = new VisualizationQueryBuilder({ col26: 'test' } as any, [
      ...wideHeaders,
      { header: 'col26', column: 26 }
    ])
    expect(builder.build()).toBe("SELECT * WHERE AA = 'test'")
  })

  it('should reject a where column that is not in the sheet', () => {
    const builder = new VisualizationQueryBuilder(
      { unknown: 'value' } as any,
      headers
    )
    expect(() => builder.build()).toThrow(InvalidWhereKeyError)
    expect(() => builder.build()).toThrow('The where key "unknown" is invalid.')
  })

  it('should reject an unknown column even when other columns are valid', () => {
    const builder = new VisualizationQueryBuilder(
      { name: 'Alice', nmae: 'Bob' } as any,
      headers
    )
    expect(() => builder.build()).toThrow(InvalidWhereKeyError)
  })

  it('should match column names by exact case', () => {
    const builder = new VisualizationQueryBuilder(
      { Name: 'Alice' } as any,
      headers
    )
    expect(() => builder.build()).toThrow(InvalidWhereKeyError)
  })
})
