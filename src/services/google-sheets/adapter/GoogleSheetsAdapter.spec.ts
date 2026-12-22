import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GoogleSheetsAdapter } from './GoogleSheetsAdapter'
import { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import { IGoogleSheetsService } from '@/services/google-sheets/IGoogleSheetsService'
import { SheetNotFoundError } from '@/errors/SheetNotFoundError'

vi.mock('../GoogleSheetsService')

describe('GoogleSheetsAdapter', () => {
  let adapter: GoogleSheetsAdapter
  let mockSheetService: IGoogleSheetsService
  const credentials: HolySheetsCredentials = {
    spreadsheetId: 'test-spreadsheet-id',
    auth: {} as any
  }

  beforeEach(() => {
    mockSheetService = {
      getValues: vi.fn(),
      batchGetValues: vi.fn(),
      appendValues: vi.fn(),
      batchClearValues: vi.fn(),
      batchUpdateValues: vi.fn(),
      getAuth: vi.fn()
    } as unknown as IGoogleSheetsService

    adapter = new GoogleSheetsAdapter(credentials, undefined)
    ;(adapter as any).sheetService = mockSheetService
    ;(adapter as any).sheets = {
      spreadsheets: {
        get: vi.fn(),
        batchUpdate: vi.fn()
      }
    }
  })

  it('should get a single row', async () => {
    const expectedRow = ['A1', 'B1', 'C1']
    ;(mockSheetService.getValues as ReturnType<typeof vi.fn>).mockResolvedValue([
      expectedRow
    ])

    const result = await adapter.getSingleRow('Sheet1', 1)

    expect(result).toEqual(expectedRow)
    expect(mockSheetService.getValues).toHaveBeenCalledWith('Sheet1!1:1')
  })

  it('should get multiple rows', async () => {
    ;(mockSheetService.batchGetValues as ReturnType<typeof vi.fn>).mockResolvedValue(
      [[['A1', 'B1']], [['A2', 'B2']]]
    )

    const result = await adapter.getMultipleRows('Sheet1', [1, 2])

    expect(result).toEqual([
      ['A1', 'B1'],
      ['A2', 'B2']
    ])
    expect(mockSheetService.batchGetValues).toHaveBeenCalledWith([
      'Sheet1!1:1',
      'Sheet1!2:2'
    ])
  })

  it('should append multiple rows', async () => {
    const rows = [
      ['1', 'Bulbasaur'],
      ['2', 'Ivysaur']
    ]

    await adapter.appendMultipleRows('Sheet1', rows)

    expect(mockSheetService.appendValues).toHaveBeenCalledWith('Sheet1', rows)
  })

  it('should get multiple columns', async () => {
    ;(mockSheetService.batchGetValues as ReturnType<typeof vi.fn>).mockResolvedValue(
      [[['A1'], ['A2']], [['B1'], ['B2']]]
    )

    const result = await adapter.getMultipleColumns('Sheet1', [1, 2])

    expect(result).toEqual([
      ['A1', 'A2'],
      ['B1', 'B2']
    ])
    expect(mockSheetService.batchGetValues).toHaveBeenCalledWith([
      'Sheet1!B2:B',
      'Sheet1!C2:C'
    ])
  })

  it('should clear multiple rows', async () => {
    await adapter.clearMultipleRows('Sheet1', [2, 4])

    expect(mockSheetService.batchClearValues).toHaveBeenCalledWith([
      'Sheet1!2:2',
      'Sheet1!4:4'
    ])
  })

  it('should update multiple rows', async () => {
    const rowIndexes = [3, 5]
    const data = [
      ['x', 'y'],
      ['z', null]
    ]

    await adapter.updateMultipleRows('Sheet1', rowIndexes, data)

    expect(mockSheetService.batchUpdateValues).toHaveBeenCalledWith([
      { range: 'Sheet1!3:3', values: [['x', 'y']] },
      { range: 'Sheet1!5:5', values: [['z', null]] }
    ])
  })

  it('should delete rows sorted from bottom to top', async () => {
    vi.spyOn(adapter, 'getSheetId').mockResolvedValue(42)
    const batchUpdate = vi.fn().mockResolvedValue({})
    ;(adapter as any).sheets = {
      spreadsheets: {
        batchUpdate
      }
    }

    await adapter.deleteRows('Sheet1', [2, 5, 3])

    expect(batchUpdate).toHaveBeenCalledWith({
      spreadsheetId: credentials.spreadsheetId,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: 42,
                dimension: 'ROWS',
                startIndex: 4,
                endIndex: 5
              }
            }
          },
          {
            deleteDimension: {
              range: {
                sheetId: 42,
                dimension: 'ROWS',
                startIndex: 2,
                endIndex: 3
              }
            }
          },
          {
            deleteDimension: {
              range: {
                sheetId: 42,
                dimension: 'ROWS',
                startIndex: 1,
                endIndex: 2
              }
            }
          }
        ]
      }
    })
  })

  it('should get spreadsheet', async () => {
    const expectedSpreadsheet = { spreadsheetId: 'test-spreadsheet-id' }
    ;(adapter as any).sheets = {
      spreadsheets: {
        get: vi.fn().mockResolvedValue({ data: expectedSpreadsheet })
      }
    }

    const result = await adapter.getSpreadsheet()

    expect(result).toEqual(expectedSpreadsheet)
    expect((adapter as any).sheets.spreadsheets.get).toHaveBeenCalledWith({
      spreadsheetId: credentials.spreadsheetId
    })
  })

  it('should get sheet id', async () => {
    vi.spyOn(adapter, 'getSpreadsheet').mockResolvedValue({
      sheets: [{ properties: { title: 'Sheet1', sheetId: 123 } }]
    } as any)

    const result = await adapter.getSheetId('Sheet1')

    expect(result).toBe(123)
  })

  it('should return sheet id 0 when sheet exists without sheetId', async () => {
    vi.spyOn(adapter, 'getSpreadsheet').mockResolvedValue({
      sheets: [{ properties: { title: 'Sheet1' } }]
    } as any)

    const result = await adapter.getSheetId('Sheet1')

    expect(result).toBe(0)
  })

  it('should throw SheetNotFoundError if sheet is not found', async () => {
    vi.spyOn(adapter, 'getSpreadsheet').mockResolvedValue({ sheets: [] } as any)

    await expect(adapter.getSheetId('MissingSheet')).rejects.toThrow(
      new SheetNotFoundError('MissingSheet')
    )
  })

  it('should get auth client', () => {
    const authClient = { client: 'auth-client' }
    ;(mockSheetService.getAuth as ReturnType<typeof vi.fn>).mockReturnValue(
      authClient
    )

    const result = adapter.getAuth()

    expect(result).toEqual(authClient)
    expect(mockSheetService.getAuth).toHaveBeenCalled()
  })

  it('should use injected sheets instance when provided in constructor', async () => {
    const spreadsheetsGet = vi.fn().mockResolvedValue({ data: { sheets: [] } })
    const injectedSheets = {
      spreadsheets: {
        get: spreadsheetsGet
      }
    } as any

    const adapterWithInjectedSheets = new GoogleSheetsAdapter(
      credentials,
      injectedSheets
    )

    await adapterWithInjectedSheets.getSpreadsheet()

    expect(spreadsheetsGet).toHaveBeenCalledWith({
      spreadsheetId: credentials.spreadsheetId
    })
  })

  describe('sparse data', () => {
    it('should return an empty row when the requested row is blank', async () => {
      // The API omits `values` for an empty range.
      ;(mockSheetService.getValues as ReturnType<typeof vi.fn>).mockResolvedValue(
        []
      )

      await expect(adapter.getSingleRow('Sheet1', 1)).resolves.toEqual([])
    })

    it('should return an empty row for each blank row in a batch', async () => {
      ;(
        mockSheetService.batchGetValues as ReturnType<typeof vi.fn>
      ).mockResolvedValue([[['1', 'Alice']], [], [['3', 'Carol']]])

      await expect(
        adapter.getMultipleRows('Sheet1', [2, 3, 4])
      ).resolves.toEqual([['1', 'Alice'], [], ['3', 'Carol']])
    })

    it('should return an empty string for empty cells inside a column', async () => {
      ;(
        mockSheetService.batchGetValues as ReturnType<typeof vi.fn>
      ).mockResolvedValue([[['Alice'], [], ['Carol']]])

      await expect(adapter.getMultipleColumns('Sheet1', [0])).resolves.toEqual(
        [['Alice', '', 'Carol']]
      )
    })
  })

  describe('header row', () => {
    it('should read columns from the row below the header row', async () => {
      ;(
        mockSheetService.batchGetValues as ReturnType<typeof vi.fn>
      ).mockResolvedValue([[], []])

      await adapter.getMultipleColumns('Sheet1', [0, 2], 3)

      expect(mockSheetService.batchGetValues).toHaveBeenCalledWith([
        'Sheet1!A4:A',
        'Sheet1!C4:C'
      ])
    })

    it('should default to a header on the first row', async () => {
      ;(
        mockSheetService.batchGetValues as ReturnType<typeof vi.fn>
      ).mockResolvedValue([[]])

      await adapter.getMultipleColumns('Sheet1', [1])

      expect(mockSheetService.batchGetValues).toHaveBeenCalledWith([
        'Sheet1!B2:B'
      ])
    })
  })

  describe('empty inputs', () => {
    it('should not call the API when there is nothing to do', async () => {
      const batchUpdate = (adapter as any).sheets.spreadsheets.batchUpdate
      const get = (adapter as any).sheets.spreadsheets.get

      await expect(adapter.getMultipleRows('Sheet1', [])).resolves.toEqual([])
      await expect(adapter.getMultipleColumns('Sheet1', [])).resolves.toEqual(
        []
      )
      await adapter.clearMultipleRows('Sheet1', [])
      await adapter.updateMultipleRows('Sheet1', [], [])
      await adapter.appendMultipleRows('Sheet1', [])
      // A batchUpdate without requests is rejected by the API.
      await adapter.deleteRows('Sheet1', [])

      expect(mockSheetService.batchGetValues).not.toHaveBeenCalled()
      expect(mockSheetService.batchClearValues).not.toHaveBeenCalled()
      expect(mockSheetService.batchUpdateValues).not.toHaveBeenCalled()
      expect(mockSheetService.appendValues).not.toHaveBeenCalled()
      expect(get).not.toHaveBeenCalled()
      expect(batchUpdate).not.toHaveBeenCalled()
    })
  })

  it('should delete each row once even if its index is repeated', async () => {
    const sheets = (adapter as any).sheets.spreadsheets
    sheets.get.mockResolvedValue({
      data: { sheets: [{ properties: { title: 'Sheet1', sheetId: 0 } }] }
    })
    sheets.batchUpdate.mockResolvedValue({})

    await adapter.deleteRows('Sheet1', [3, 5, 3])

    const { requests } = sheets.batchUpdate.mock.calls[0][0].requestBody
    expect(
      requests.map((request: any) => request.deleteDimension.range.startIndex)
    ).toEqual([4, 2])
  })
})
