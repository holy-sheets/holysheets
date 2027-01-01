import { beforeEach, describe, expect, it, vi } from 'vitest'
import HolySheets from '@/index'
import { MultipleRecordsFoundForUniqueError } from '@/errors/MultipleRecordsFoundForUniqueError'
import { RecordNotFoundError } from '@/errors/RecordNotFoundError'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'
import { DuplicatedHeaderError } from '@/errors/DuplicatedHeaderError'
import { NoHeadersError } from '@/errors/NoHeadersError'
import { InvalidHeaderError } from '@/errors/InvalidHeaderError'

/**
 * End-to-end tests for the authenticated mode.
 *
 * Instead of mocking each layer, the whole HolySheets stack runs against an
 * in-memory fake of the Google Sheets REST client. The fake mimics the parts
 * of the real API that matter for row arithmetic: A1 ranges, per-range
 * trimming of trailing empty cells/rows, and row deletion by 0-based index.
 * It also adds sheets the way the real API does: titles are unique without
 * regard to case, cells outside the grid cannot be written, and a batch of
 * requests is applied entirely or not at all. It creates spreadsheets too,
 * with their sheets and first rows, or not at all.
 */

interface FakeSheet {
  sheetId: number
  grid: string[][]
  rowCount?: number
  columnCount?: number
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
      create: async ({ requestBody }: { requestBody: any }) => {
        const refuse = (message: string) =>
          Object.assign(new Error(message), { status: 400 })
        const requested: any[] = requestBody.sheets ?? [
          { properties: { title: 'Sheet1' } }
        ]
        const created = new Map<string, FakeSheet>()
        const taken = new Set<string>()
        requested.forEach((sheet, index) => {
          const title: string = sheet.properties?.title ?? `Sheet${index + 1}`
          if (taken.has(title.toLowerCase())) {
            throw refuse(
              `Invalid sheets[${index}]: A sheet with the name "${title}" already exists.`
            )
          }
          taken.add(title.toLowerCase())
          const rowCount = sheet.properties?.gridProperties?.rowCount ?? 1000
          const columnCount =
            sheet.properties?.gridProperties?.columnCount ?? 26
          const grid: string[][] = (sheet.data?.[0]?.rowData ?? []).map(
            (row: any) =>
              (row.values ?? []).map(
                (cell: any) => cell.userEnteredValue?.stringValue ?? ''
              )
          )
          if (
            grid.length > rowCount ||
            grid.some(row => row.length > columnCount)
          ) {
            throw refuse(
              `Invalid sheets[${index}].data[0]: GridData does not fit the grid of the sheet.`
            )
          }
          created.set(title, {
            // The first sheet of a spreadsheet has the ID 0.
            sheetId: index === 0 ? 0 : 1000 + index,
            grid,
            rowCount,
            columnCount
          })
        })

        const spreadsheetId = `created-${spreadsheets.size + 1}`
        spreadsheets.set(spreadsheetId, created)
        return {
          data: {
            spreadsheetId,
            spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
            properties: { title: requestBody.properties?.title ?? '' },
            sheets: [...created].map(([title, sheet], index) => ({
              properties: {
                title,
                sheetId: sheet.sheetId,
                index,
                gridProperties: {
                  rowCount: sheet.rowCount,
                  columnCount: sheet.columnCount
                }
              }
            }))
          }
        }
      },
      get: async ({ spreadsheetId }: { spreadsheetId: string }) => ({
        data: {
          sheets: [...(spreadsheets.get(spreadsheetId) ?? [])].map(
            ([title, sheet], index) => ({
              properties: {
                title,
                sheetId: sheet.sheetId,
                index,
                gridProperties: {
                  rowCount: sheet.rowCount ?? 1000,
                  columnCount: sheet.columnCount ?? 26
                }
              }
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
        // Requests are applied to a copy that replaces the spreadsheet only
        // when all of them succeed.
        let draft: [string, FakeSheet][] = [
          ...(spreadsheets.get(spreadsheetId) ?? [])
        ].map(([title, sheet]) => [
          title,
          { ...sheet, grid: sheet.grid.map(row => [...row]) }
        ])
        const sheetWithId = (sheetId: number): FakeSheet => {
          const entry = draft.find(([, sheet]) => sheet.sheetId === sheetId)
          if (!entry) {
            throw new Error(`No sheet with id: ${sheetId}`)
          }
          return entry[1]
        }
        const replies: any[] = []

        requestBody.requests.forEach((request, position) => {
          if (request.addSheet) {
            const { title, sheetId, index, gridProperties } =
              request.addSheet.properties
            if (
              draft.some(([name]) => name.toLowerCase() === title.toLowerCase())
            ) {
              throw new Error(
                `Invalid requests[${position}].addSheet: A sheet with the name "${title}" already exists. Please enter another name.`
              )
            }
            if (draft.some(([, sheet]) => sheet.sheetId === sheetId)) {
              throw new Error(
                `Invalid requests[${position}].addSheet: A sheet with the ID "${sheetId}" already exists.`
              )
            }
            const sheet: FakeSheet = {
              sheetId,
              grid: [],
              rowCount: gridProperties?.rowCount ?? 1000,
              columnCount: gridProperties?.columnCount ?? 26
            }
            const at = index ?? draft.length
            draft = [...draft.slice(0, at), [title, sheet], ...draft.slice(at)]
            replies.push({
              addSheet: {
                properties: {
                  sheetId,
                  title,
                  index: at,
                  gridProperties: {
                    rowCount: sheet.rowCount,
                    columnCount: sheet.columnCount
                  }
                }
              }
            })
          } else if (request.updateCells) {
            const { start, rows } = request.updateCells
            const sheet = sheetWithId(start.sheetId)
            rows.forEach((row: any, offset: number) => {
              const values: string[] = row.values.map(
                (cell: any) => cell.userEnteredValue.stringValue
              )
              const lastColumn = start.columnIndex + values.length
              if (lastColumn > (sheet.columnCount ?? 26)) {
                throw new Error(
                  `Invalid requests[${position}].updateCells: Attempting to write column: ${lastColumn - 1}, beyond the last requested column of: ${(sheet.columnCount ?? 26) - 1}`
                )
              }
              const rowIndex = start.rowIndex + offset
              while (sheet.grid.length <= rowIndex) {
                sheet.grid.push([])
              }
              values.forEach((value, column) => {
                sheet.grid[rowIndex][start.columnIndex + column] = value
              })
            })
            replies.push({})
          } else if (request.deleteDimension) {
            const { sheetId, startIndex, endIndex } =
              request.deleteDimension.range
            sheetWithId(sheetId).grid.splice(startIndex, endIndex - startIndex)
            replies.push({})
          } else {
            throw new Error(
              `Unsupported request in fake: ${Object.keys(request).join(', ')}`
            )
          }
        })

        spreadsheets.set(spreadsheetId, new Map(draft))
        return { data: { replies } }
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

function tabsOf(spreadsheetId: string): string[] {
  return [...(spreadsheets.get(spreadsheetId)?.keys() ?? [])]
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

  describe('creating sheets', () => {
    // A real spreadsheet always has at least one sheet.
    const open = () => {
      seed('book', 'Sheet1', [])
      return new HolySheets({ spreadsheetId: 'book', auth: {} as any })
    }

    it('creates a sheet with headers that is ready to insert into and read', async () => {
      const db = open()

      const created = await db.createSheet('Users', {
        headers: ['id', 'name', 'role']
      })

      expect(created).toEqual({
        sheetId: expect.any(Number),
        title: 'Users',
        index: 1,
        rowCount: 1000,
        columnCount: 26,
        headers: ['id', 'name', 'role']
      })
      expect(tabsOf('book')).toEqual(['Sheet1', 'Users'])
      expect(gridOf('book', 'Users')).toEqual([['id', 'name', 'role']])

      const users = db.base<User>('Users')
      await users.insert({
        data: [
          { id: '1', name: 'Alice', role: 'admin' },
          { id: '2', name: 'Bob', role: 'user' }
        ]
      })

      expect(gridOf('book', 'Users')).toEqual([
        ['id', 'name', 'role'],
        ['1', 'Alice', 'admin'],
        ['2', 'Bob', 'user']
      ])
      expect(await users.findMany({ where: { role: 'user' } })).toEqual([
        { id: '2', name: 'Bob', role: 'user' }
      ])
    })

    it('gives the new sheet an ID no other sheet has', async () => {
      const db = open()
      seed('book', 'Orders', [['id']])

      const created = await db.createSheet('Users', { headers: ['id'] })

      expect([0, 1]).not.toContain(created.sheetId)
      // deleting rows goes by sheet ID: it must reach the new sheet only
      const users = db.base<{ id: string }>('Users')
      await users.insert({ data: [{ id: '1' }, { id: '2' }] })
      await users.deleteMany({ where: { id: '1' } })
      expect(gridOf('book', 'Users')).toEqual([['id'], ['2']])
      expect(gridOf('book', 'Orders')).toEqual([['id']])
    })

    it('creates an empty sheet when no headers are given', async () => {
      const db = open()

      const created = await db.createSheet('Notes')

      expect(created.headers).toEqual([])
      expect(gridOf('book', 'Notes')).toEqual([])
      await expect(
        db.base('Notes').insert({ data: [{ text: 'hello' }] })
      ).rejects.toThrow(NoHeadersError)
    })

    it.each(['Users', 'users', 'USERS'])(
      'rejects "%s" when the sheet exists and leaves it untouched',
      async name => {
        const db = open()
        seed('book', 'Users', USERS)

        await expect(
          db.createSheet(name, { headers: ['other'] })
        ).rejects.toThrow(SheetAlreadyExistsError)
        expect(tabsOf('book')).toEqual(['Sheet1', 'Users'])
        expect(gridOf('book', 'Users')).toEqual(USERS)
      }
    )

    it('creates nothing when the headers are invalid', async () => {
      const db = open()

      await expect(
        db.createSheet('Users', { headers: ['id', 'id'] })
      ).rejects.toThrow(DuplicatedHeaderError)
      expect(tabsOf('book')).toEqual(['Sheet1'])
    })

    it('fits more headers than the default 26 columns', async () => {
      const db = open()
      const headers = Array.from({ length: 30 }, (_, i) => `column_${i + 1}`)

      const created = await db.createSheet('Wide', { headers })

      expect(created.columnCount).toBe(30)
      expect(gridOf('book', 'Wide')).toEqual([headers])
      expect(await db.base('Wide').getHeaders()).toHaveLength(30)
    })

    it('places the sheet at the requested position with the requested size', async () => {
      const db = open()
      seed('book', 'Orders', [['id']])

      const created = await db.createSheet('Users', {
        headers: ['id'],
        index: 0,
        rowCount: 50,
        columnCount: 5
      })

      expect(created).toMatchObject({ index: 0, rowCount: 50, columnCount: 5 })
      expect(tabsOf('book')).toEqual(['Users', 'Sheet1', 'Orders'])
    })

    it('keeps the instance on its current sheet', async () => {
      const db = open()
      seed('book', 'Orders', [['id'], ['7']])
      const orders = db.base<{ id: string }>('Orders')

      await db.createSheet('Users', { headers: ['id', 'name'] })

      expect(await orders.findMany()).toEqual([{ id: '7' }])
    })

    it('reads the headers of a recreated sheet, not the ones cached before', async () => {
      const db = open()
      seed('book', 'Users', USERS)
      await db.base('Users').getHeaders()
      spreadsheets.get('book')?.delete('Users')

      await db.createSheet('Users', { headers: ['email'] })

      expect(await db.base('Users').getHeaders()).toEqual([
        { header: 'email', column: 0 }
      ])
    })
  })

  describe('creating spreadsheets', () => {
    const auth = {} as any

    it('creates a spreadsheet whose sheets are ready to insert into and read', async () => {
      const created = await HolySheets.createSpreadsheet({
        auth,
        title: 'Shop',
        sheets: [
          { name: 'Users', headers: ['id', 'name', 'role'] },
          { name: 'Orders', headers: ['id', 'total'] }
        ]
      })

      expect(created).toEqual({
        spreadsheetId: 'created-1',
        url: 'https://docs.google.com/spreadsheets/d/created-1/edit',
        title: 'Shop',
        sheets: [
          {
            sheetId: expect.any(Number),
            title: 'Users',
            index: 0,
            rowCount: 1000,
            columnCount: 26,
            headers: ['id', 'name', 'role']
          },
          {
            sheetId: expect.any(Number),
            title: 'Orders',
            index: 1,
            rowCount: 1000,
            columnCount: 26,
            headers: ['id', 'total']
          }
        ]
      })
      expect(tabsOf(created.spreadsheetId)).toEqual(['Users', 'Orders'])
      expect(gridOf(created.spreadsheetId, 'Orders')).toEqual([['id', 'total']])

      const users = new HolySheets({
        spreadsheetId: created.spreadsheetId,
        auth
      }).base<User>('Users')
      await users.insert({
        data: [
          { id: '1', name: 'Alice', role: 'admin' },
          { id: '2', name: 'Bob', role: 'user' }
        ]
      })

      expect(await users.findMany({ where: { role: 'user' } })).toEqual([
        { id: '2', name: 'Bob', role: 'user' }
      ])
      expect(gridOf(created.spreadsheetId, 'Users')).toEqual([
        ['id', 'name', 'role'],
        ['1', 'Alice', 'admin'],
        ['2', 'Bob', 'user']
      ])
    })

    it('leaves other spreadsheets alone', async () => {
      seed('book', 'Users', USERS)

      const created = await HolySheets.createSpreadsheet({
        auth,
        title: 'Another',
        sheets: [{ name: 'Users', headers: ['id'] }]
      })

      expect(created.spreadsheetId).not.toBe('book')
      expect(gridOf('book', 'Users')).toEqual(USERS)
      expect(await connect('book', 'Users').findMany()).toHaveLength(4)
    })

    it('reports the sheet Google makes when none is asked for', async () => {
      const created = await HolySheets.createSpreadsheet({
        auth,
        title: 'Blank'
      })

      expect(created.sheets).toEqual([
        {
          sheetId: 0,
          title: 'Sheet1',
          index: 0,
          rowCount: 1000,
          columnCount: 26,
          headers: []
        }
      ])
      await expect(
        connect(created.spreadsheetId, 'Sheet1').insert({ data: [{ id: '1' }] })
      ).rejects.toBeInstanceOf(NoHeadersError)
    })

    it('lets more sheets be added to it afterwards', async () => {
      const { spreadsheetId } = await HolySheets.createSpreadsheet({
        auth,
        title: 'Shop',
        sheets: [{ name: 'Users', headers: ['id'] }]
      })
      const db = new HolySheets({ spreadsheetId, auth })

      await db.createSheet('Orders', { headers: ['id', 'total'] })

      expect(tabsOf(spreadsheetId)).toEqual(['Users', 'Orders'])
      await expect(db.createSheet('users')).rejects.toBeInstanceOf(
        SheetAlreadyExistsError
      )
    })

    it('fits a header row wider than the default grid', async () => {
      const headers = Array.from({ length: 30 }, (_, i) => `column_${i + 1}`)

      const created = await HolySheets.createSpreadsheet({
        auth,
        title: 'Wide',
        sheets: [{ name: 'Wide', headers, columnCount: 5 }]
      })

      expect(created.sheets[0].columnCount).toBe(30)
      expect(gridOf(created.spreadsheetId, 'Wide')).toEqual([headers])
    })

    it('fits a header row wider than the grid that was asked for', async () => {
      const created = await HolySheets.createSpreadsheet({
        auth,
        title: 'Narrow',
        sheets: [
          { name: 'Narrow', headers: ['a', 'b', 'c', 'd'], columnCount: 2 }
        ]
      })

      expect(created.sheets[0].columnCount).toBe(4)
      expect(gridOf(created.spreadsheetId, 'Narrow')).toEqual([
        ['a', 'b', 'c', 'd']
      ])
    })

    it.each([
      [
        'a sheet name used twice',
        [{ name: 'Users' }, { name: 'users' }],
        SheetAlreadyExistsError
      ],
      [
        'a repeated header',
        [{ name: 'Users', headers: ['id', 'id'] }],
        DuplicatedHeaderError
      ],
      [
        'an empty header',
        [{ name: 'Users', headers: ['id', ''] }],
        InvalidHeaderError
      ]
    ])('creates nothing when given %s', async (_, sheets, error) => {
      await expect(
        HolySheets.createSpreadsheet({ auth, title: 'Shop', sheets })
      ).rejects.toBeInstanceOf(error)
      expect(spreadsheets.size).toBe(0)
    })
  })
})
