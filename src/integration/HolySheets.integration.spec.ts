import { beforeEach, describe, expect, it, vi } from 'vitest'
import HolySheets from '@/index'
import { MultipleRecordsFoundForUniqueError } from '@/errors/MultipleRecordsFoundForUniqueError'
import { RecordNotFoundError } from '@/errors/RecordNotFoundError'

/**
 * End-to-end tests for the authenticated mode.
 *
 * Instead of mocking each layer, the whole HolySheets stack runs against an
 * in-memory fake of the Google Sheets REST client. The fake mimics the parts
 * of the real API that matter for row arithmetic: A1 ranges, per-range
 * trimming of trailing empty cells/rows, and row deletion by 0-based index.
 */

interface FakeSheet {
  sheetId: number
  grid: string[][]
}

const { spreadsheets, fakeApi } = vi.hoisted(() => {
  const spreadsheets = new Map<string, Map<string, FakeSheet>>()

  const columnToIndex = (letters: string): number =>
    letters
      .split('')
      .reduce((acc, char) => acc * 26 + (char.charCodeAt(0) - 64), 0) - 1

  const getSheet = (spreadsheetId: string, range: string) => {
    const separator = range.lastIndexOf('!')
    const name = range.slice(0, separator)
    const sheet = spreadsheets.get(spreadsheetId)?.get(name)
    if (!sheet) {
      throw new Error(`Unable to parse range: ${range}`)
    }
    return { sheet, reference: range.slice(separator + 1) }
  }

  const trimTrailing = <T>(items: T[], isEmpty: (item: T) => boolean): T[] => {
    let end = items.length
    while (end > 0 && isEmpty(items[end - 1])) {
      end -= 1
    }
    return items.slice(0, end)
  }

  const readRange = (
    spreadsheetId: string,
    range: string
  ): string[][] | undefined => {
    const { sheet, reference } = getSheet(spreadsheetId, range)

    const rowMatch = /^(\d+):(\d+)$/.exec(reference)
    if (rowMatch) {
      const row = trimTrailing(
        sheet.grid[Number(rowMatch[1]) - 1] ?? [],
        cell => cell === '' || cell === undefined
      )
      return row.length > 0 ? [row] : undefined
    }

    const columnMatch = /^([A-Z]+)(\d+)?:([A-Z]+)$/.exec(reference)
    if (columnMatch) {
      const column = columnToIndex(columnMatch[1])
      const firstRow = columnMatch[2] ? Number(columnMatch[2]) : 1
      const cells = trimTrailing(
        sheet.grid.slice(firstRow - 1).map(row => row[column] ?? ''),
        cell => cell === ''
      )
      // The real API returns an empty array for an empty cell in the middle.
      return cells.length > 0
        ? cells.map(cell => (cell === '' ? [] : [cell]))
        : undefined
    }

    throw new Error(`Unable to parse range: ${range}`)
  }

  const rowNumber = (reference: string): number => {
    const match = /^(\d+):(\d+)$/.exec(reference)
    if (!match) {
      throw new Error(`Unsupported range in fake: ${reference}`)
    }
    return Number(match[1])
  }

  const fakeApi = {
    spreadsheets: {
      get: async ({ spreadsheetId }: { spreadsheetId: string }) => ({
        data: {
          sheets: [...(spreadsheets.get(spreadsheetId) ?? [])].map(
            ([title, sheet]) => ({
              properties: { title, sheetId: sheet.sheetId }
            })
          )
        }
      }),
      batchUpdate: async ({
        spreadsheetId,
        requestBody
      }: {
        spreadsheetId: string
        requestBody: { requests: any[] }
      }) => {
        if (requestBody.requests.length === 0) {
          throw new Error('Must specify at least one request.')
        }
        for (const request of requestBody.requests) {
          const { sheetId, startIndex, endIndex } =
            request.deleteDimension.range
          const sheet = [...(spreadsheets.get(spreadsheetId)?.values() ?? [])]
            .filter(candidate => candidate.sheetId === sheetId)
            .at(0)
          if (!sheet) {
            throw new Error(`No sheet with id: ${sheetId}`)
          }
          sheet.grid.splice(startIndex, endIndex - startIndex)
        }
        return { data: {} }
      },
      values: {
        get: async (params: { spreadsheetId: string; range: string }) => ({
          data: { values: readRange(params.spreadsheetId, params.range) }
        }),
        batchGet: async (params: {
          spreadsheetId: string
          ranges: string[]
        }) => ({
          data: {
            valueRanges: params.ranges.map(range => ({
              range,
              values: readRange(params.spreadsheetId, range)
            }))
          }
        }),
        batchUpdate: async (params: {
          spreadsheetId: string
          requestBody: { data: { range: string; values: string[][] }[] }
        }) => {
          for (const { range, values } of params.requestBody.data) {
            const { sheet, reference } = getSheet(params.spreadsheetId, range)
            const index = rowNumber(reference) - 1
            while (sheet.grid.length <= index) {
              sheet.grid.push([])
            }
            sheet.grid[index] = values[0].map(value => value ?? '')
          }
          return { data: {} }
        },
        batchClear: async (params: {
          spreadsheetId: string
          requestBody: { ranges: string[] }
        }) => {
          for (const range of params.requestBody.ranges) {
            const { sheet, reference } = getSheet(params.spreadsheetId, range)
            sheet.grid[rowNumber(reference) - 1] = []
          }
          return { data: {} }
        },
        append: async (params: {
          spreadsheetId: string
          range: string
          requestBody: { values: string[][] }
        }) => {
          const { sheet } = getSheet(params.spreadsheetId, params.range)
          const used = trimTrailing(sheet.grid, row =>
            row.every(cell => cell === '' || cell === undefined)
          )
          sheet.grid.length = used.length
          sheet.grid.push(
            ...params.requestBody.values.map(row =>
              row.map(value => value ?? '')
            )
          )
          return { data: {} }
        }
      }
    }
  }

  return { spreadsheets, fakeApi }
})

vi.mock('googleapis', () => ({
  google: { sheets: () => fakeApi }
}))

interface User {
  id: string
  name: string
  role: string
}

function seed(spreadsheetId: string, sheetName: string, grid: string[][]) {
  const sheets = spreadsheets.get(spreadsheetId) ?? new Map()
  // sheetId 0 is what Google assigns to the first tab of every spreadsheet.
  sheets.set(sheetName, { sheetId: sheets.size, grid: grid.map(r => [...r]) })
  spreadsheets.set(spreadsheetId, sheets)
}

function gridOf(spreadsheetId: string, sheetName: string): string[][] {
  return spreadsheets.get(spreadsheetId)?.get(sheetName)?.grid ?? []
}

function connect<RecordType extends object = User>(
  spreadsheetId: string,
  sheetName: string,
  options: { headerRow?: number } = {}
) {
  const instance = new HolySheets<RecordType>({
    spreadsheetId,
    auth: {} as any
  })
  return instance.base(sheetName, options) as any
}

const USERS = [
  ['id', 'name', 'role'],
  ['1', 'Alice', 'admin'],
  ['2', 'Bob', 'user'],
  ['3', 'Carol', 'user'],
  ['4', 'Dave', 'admin']
]

describe('HolySheets (authenticated) against an in-memory Sheets API', () => {
  beforeEach(() => {
    spreadsheets.clear()
  })

  describe('basic reads', () => {
    it('finds records with and without filters', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      expect(await users.findMany({})).toHaveLength(4)
      expect(await users.findMany({ where: { role: 'user' } })).toEqual([
        { id: '2', name: 'Bob', role: 'user' },
        { id: '3', name: 'Carol', role: 'user' }
      ])
      expect(await users.findFirst({ where: { name: 'Dave' } })).toEqual({
        id: '4',
        name: 'Dave',
        role: 'admin'
      })
    })

    it('returns no records and makes no destructive call when nothing matches', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      expect(await users.findMany({ where: { name: 'Nobody' } })).toEqual([])
      await expect(
        users.deleteMany({ where: { name: 'Nobody' } })
      ).resolves.toEqual([])
      await expect(
        users.clearMany({ where: { name: 'Nobody' } })
      ).resolves.toEqual([])
      expect(gridOf('book', 'Users')).toEqual(USERS)
    })
  })

  describe('custom header row', () => {
    const WITH_TITLE = [['Team directory'], ...USERS]

    it('reads the rows below the header row', async () => {
      seed('book', 'Users', WITH_TITLE)
      const users = connect('book', 'Users', { headerRow: 2 })

      expect(await users.findMany({})).toEqual([
        { id: '1', name: 'Alice', role: 'admin' },
        { id: '2', name: 'Bob', role: 'user' },
        { id: '3', name: 'Carol', role: 'user' },
        { id: '4', name: 'Dave', role: 'admin' }
      ])
      expect(await users.findMany({ where: { name: 'Bob' } })).toEqual([
        { id: '2', name: 'Bob', role: 'user' }
      ])
    })

    it('deletes, clears and updates the matched row, not a neighbour', async () => {
      seed('book', 'Users', WITH_TITLE)
      const users = connect('book', 'Users', { headerRow: 2 })

      await users.updateMany({ where: { name: 'Alice' }, data: { role: 'x' } })
      expect(gridOf('book', 'Users')[2]).toEqual(['1', 'Alice', 'x'])

      await users.clearMany({ where: { name: 'Dave' } })
      expect(gridOf('book', 'Users')[5]).toEqual([])

      await users.deleteMany({ where: { name: 'Bob' } })
      expect(gridOf('book', 'Users').map(row => row[1])).toEqual([
        undefined,
        'name',
        'Alice',
        'Carol',
        undefined
      ])
    })

    it('does not reuse headers cached for another header row', async () => {
      seed('book', 'Users', WITH_TITLE)
      const instance = new HolySheets<User>({
        spreadsheetId: 'book',
        auth: {} as any
      }) as any

      await expect(
        instance.base('Users', { headerRow: 1 }).getHeaders()
      ).resolves.toEqual([{ header: 'Team directory', column: 0 }])
      await expect(
        instance.base('Users', { headerRow: 2 }).getHeaders()
      ).resolves.toEqual([
        { header: 'id', column: 0 },
        { header: 'name', column: 1 },
        { header: 'role', column: 2 }
      ])
    })
  })

  describe('multiple spreadsheets in the same process', () => {
    it('reads each spreadsheet with its own headers', async () => {
      seed('book-a', 'Sheet1', USERS)
      seed('book-b', 'Sheet1', [
        ['sku', 'price'],
        ['A-1', '10'],
        ['B-2', '20']
      ])

      const users = connect('book-a', 'Sheet1')
      const products = connect<{ sku: string; price: string }>(
        'book-b',
        'Sheet1'
      )

      expect(await users.findFirst({})).toEqual({
        id: '1',
        name: 'Alice',
        role: 'admin'
      })
      expect(await products.findMany({})).toEqual([
        { sku: 'A-1', price: '10' },
        { sku: 'B-2', price: '20' }
      ])
    })
  })

  describe('sparse sheets', () => {
    it('skips blank rows left behind by a clear', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      await users.clearMany({ where: { name: 'Bob' } })

      expect(await users.findMany({})).toEqual([
        { id: '1', name: 'Alice', role: 'admin' },
        { id: '3', name: 'Carol', role: 'user' },
        { id: '4', name: 'Dave', role: 'admin' }
      ])
    })

    it('finds rows whose first column is empty', async () => {
      seed('book', 'Users', [...USERS, ['', 'Eve', 'user']])
      const users = connect('book', 'Users')

      const names = (await users.findMany({})).map((u: User) => u.name)
      expect(names).toEqual(['Alice', 'Bob', 'Carol', 'Dave', 'Eve'])
    })

    it('applies string filters to columns that contain empty cells', async () => {
      seed('book', 'Users', [
        ['id', 'name', 'role'],
        ['1', 'Alice', 'admin'],
        ['2', '', 'user'],
        ['3', 'Alicia', 'user']
      ])
      const users = connect('book', 'Users')

      const ids = async (where: object) =>
        (await users.findMany({ where })).map((u: User) => u.id)

      expect(await ids({ name: { contains: 'lic' } })).toEqual(['1', '3'])
      expect(await ids({ name: { startsWith: 'Ali' } })).toEqual(['1', '3'])
      expect(await ids({ name: { endsWith: 'cia' } })).toEqual(['3'])
    })
  })

  describe('search filter', () => {
    it('treats the filter value as the regular expression', async () => {
      seed('book', 'Users', [
        ['id', 'name', 'role'],
        ['1', 'Product A', 'x'],
        ['2', 'Service (beta', 'x'],
        ['3', 'professional', 'x']
      ])
      const users = connect('book', 'Users')

      const found = await users.findMany({
        where: { name: { search: '^Pro' } }
      })
      expect(found.map((u: User) => u.id)).toEqual(['1', '3'])
    })
  })

  describe('slices', () => {
    it('findSliceOrThrow returns only the requested slice', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      const found = await users.findSliceOrThrow({ slice: [1, 3] })
      expect(found.map((u: User) => u.name)).toEqual(['Bob', 'Carol'])
    })

    it('clearSliceOrThrow clears only the requested slice', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      await users.clearSliceOrThrow({ slice: [0, 1] }, { returnRecords: true })

      expect(gridOf('book', 'Users')).toEqual([
        USERS[0],
        [],
        USERS[2],
        USERS[3],
        USERS[4]
      ])
    })
  })

  describe('unique and or-throw guards on write operations', () => {
    it.each(['deleteUnique', 'clearUnique'] as const)(
      '%s changes nothing when several records match',
      async method => {
        seed('book', 'Users', USERS)
        const users = connect('book', 'Users')

        await expect(
          users[method]({ where: { role: 'user' } }, { returnRecords: true })
        ).rejects.toThrow(MultipleRecordsFoundForUniqueError)
        await expect(
          users[method]({ where: { role: 'user' } })
        ).rejects.toThrow(MultipleRecordsFoundForUniqueError)
        expect(gridOf('book', 'Users')).toEqual(USERS)
      }
    )

    it('updateUnique changes nothing when several records match', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      await expect(
        users.updateUnique({ where: { role: 'user' }, data: { role: 'x' } })
      ).rejects.toThrow(MultipleRecordsFoundForUniqueError)
      expect(gridOf('book', 'Users')).toEqual(USERS)
    })

    it.each(['deleteManyOrThrow', 'clearManyOrThrow'] as const)(
      '%s succeeds when records match, even without returnRecords',
      async method => {
        seed('book', 'Users', USERS)
        const users = connect('book', 'Users')

        await expect(
          users[method]({ where: { name: 'Bob' } })
        ).resolves.toEqual([])
        expect(gridOf('book', 'Users').some(row => row[1] === 'Bob')).toBe(
          false
        )
      }
    )

    it.each([
      'deleteManyOrThrow',
      'deleteFirstOrThrow',
      'clearManyOrThrow',
      'clearFirstOrThrow'
    ] as const)('%s throws when no record matches', async method => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      await expect(
        users[method]({ where: { name: 'Nobody' } })
      ).rejects.toThrow(RecordNotFoundError)
      expect(gridOf('book', 'Users')).toEqual(USERS)
    })
  })

  describe('writes', () => {
    it('deletes rows on the first tab (sheetId 0)', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      await users.deleteMany({ where: { role: 'user' } })

      expect(gridOf('book', 'Users')).toEqual([USERS[0], USERS[1], USERS[4]])
    })

    it('inserts after the last row and reads the record back', async () => {
      seed('book', 'Users', USERS)
      const users = connect('book', 'Users')

      await users.insert({ data: [{ id: '5', name: 'Eve', role: 'user' }] })

      expect(await users.findLast({})).toEqual({
        id: '5',
        name: 'Eve',
        role: 'user'
      })
    })
  })
})
