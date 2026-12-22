import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GoogleSheetsAdapter } from './GoogleSheetsAdapter'
import { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import { IGoogleSheetsService } from '@/services/google-sheets/IGoogleSheetsService'
import { SheetNotFoundError } from '@/errors/SheetNotFoundError'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'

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
    ;(mockSheetService.getValues as ReturnType<typeof vi.fn>).mockResolvedValue(
      [expectedRow]
    )

    const result = await adapter.getSingleRow('Sheet1', 1)

    expect(result).toEqual(expectedRow)
    expect(mockSheetService.getValues).toHaveBeenCalledWith('Sheet1!1:1')
  })

  it('should get multiple rows', async () => {
    ;(
      mockSheetService.batchGetValues as ReturnType<typeof vi.fn>
    ).mockResolvedValue([[['A1', 'B1']], [['A2', 'B2']]])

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
    ;(
      mockSheetService.batchGetValues as ReturnType<typeof vi.fn>
    ).mockResolvedValue([
      [['A1'], ['A2']],
      [['B1'], ['B2']]
    ])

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
      ;(
        mockSheetService.getValues as ReturnType<typeof vi.fn>
      ).mockResolvedValue([])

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

      await expect(adapter.getMultipleColumns('Sheet1', [0])).resolves.toEqual([
        ['Alice', '', 'Carol']
      ])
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

  describe('addSheet', () => {
    const existingSheets = {
      data: {
        sheets: [
          { properties: { title: 'Sheet1', sheetId: 0 } },
          { properties: { title: 'Orders', sheetId: 77 } }
        ]
      }
    }

    const mocks = () => (adapter as any).sheets.spreadsheets

    const sentRequests = () =>
      mocks().batchUpdate.mock.calls[0][0].requestBody.requests

    beforeEach(() => {
      mocks().get.mockResolvedValue(existingSheets)
      mocks().batchUpdate.mockImplementation(async ({ requestBody }: any) => ({
        data: {
          replies: [
            {
              addSheet: {
                properties: {
                  ...requestBody.requests[0].addSheet.properties,
                  index: 2,
                  gridProperties: { rowCount: 1000, columnCount: 26 }
                }
              }
            }
          ]
        }
      }))
    })

    it('creates the sheet and its header row in a single request', async () => {
      const properties = await adapter.addSheet({
        title: 'Users',
        headers: ['id', 'name']
      })

      expect(mocks().batchUpdate).toHaveBeenCalledTimes(1)
      expect(mocks().batchUpdate.mock.calls[0][0].spreadsheetId).toBe(
        credentials.spreadsheetId
      )
      const [addSheet, updateCells] = sentRequests()
      const { sheetId } = addSheet.addSheet.properties
      expect(addSheet).toEqual({
        addSheet: { properties: { sheetId, title: 'Users' } }
      })
      expect(updateCells).toEqual({
        updateCells: {
          start: { sheetId, rowIndex: 0, columnIndex: 0 },
          rows: [
            {
              values: [
                { userEnteredValue: { stringValue: 'id' } },
                { userEnteredValue: { stringValue: 'name' } }
              ]
            }
          ],
          fields: 'userEnteredValue'
        }
      })
      expect(properties).toEqual({
        sheetId,
        title: 'Users',
        index: 2,
        gridProperties: { rowCount: 1000, columnCount: 26 }
      })
    })

    it('sends only the addSheet request when there are no headers', async () => {
      await adapter.addSheet({ title: 'Empty' })

      expect(sentRequests()).toHaveLength(1)
      expect(sentRequests()[0].addSheet.properties.title).toBe('Empty')
    })

    it('passes the position and the grid size along', async () => {
      await adapter.addSheet({
        title: 'Users',
        index: 0,
        rowCount: 50,
        columnCount: 8
      })

      expect(sentRequests()[0].addSheet.properties).toMatchObject({
        title: 'Users',
        index: 0,
        gridProperties: { rowCount: 50, columnCount: 8 }
      })
    })

    it('widens the grid when the headers do not fit the default 26 columns', async () => {
      const headers = Array.from({ length: 30 }, (_, i) => `column_${i + 1}`)

      await adapter.addSheet({ title: 'Wide', headers })

      expect(sentRequests()[0].addSheet.properties.gridProperties).toEqual({
        columnCount: 30
      })
    })

    it('widens a requested grid that is narrower than the headers', async () => {
      await adapter.addSheet({
        title: 'Users',
        headers: ['id', 'name', 'email'],
        columnCount: 2
      })

      expect(
        sentRequests()[0].addSheet.properties.gridProperties.columnCount
      ).toBe(3)
    })

    it('leaves the grid to Google when nothing asks for a size', async () => {
      await adapter.addSheet({ title: 'Users', headers: ['id'] })

      expect(sentRequests()[0].addSheet.properties).not.toHaveProperty(
        'gridProperties'
      )
    })

    it('never reuses the ID of an existing sheet', async () => {
      // 77 is taken by "Orders": the first draw must be discarded.
      const random = vi
        .spyOn(Math, 'random')
        .mockReturnValueOnce(76 / (2 ** 31 - 1))
        .mockReturnValueOnce(499 / (2 ** 31 - 1))

      await adapter.addSheet({ title: 'Users' })

      expect(sentRequests()[0].addSheet.properties.sheetId).toBe(500)
      random.mockRestore()
    })

    it.each(['Orders', 'orders', 'ORDERS'])(
      'rejects "%s" when a sheet with that name exists, without writing',
      async title => {
        await expect(adapter.addSheet({ title })).rejects.toThrow(
          SheetAlreadyExistsError
        )
        expect(mocks().batchUpdate).not.toHaveBeenCalled()
      }
    )

    describe('when Google refuses the request', () => {
      // Google answers in the language of the spreadsheet, here pt-BR.
      const refusal = (message: string, status = 400) =>
        Object.assign(new Error(message), { status })
      const withUsers = {
        data: {
          sheets: [
            ...existingSheets.data.sheets,
            { properties: { title: 'users', sheetId: 9 } }
          ]
        }
      }

      it('reports a sheet that someone else created in the meantime', async () => {
        mocks()
          .get.mockResolvedValueOnce(existingSheets)
          .mockResolvedValueOnce(withUsers)
        mocks().batchUpdate.mockRejectedValue(
          refusal(
            'Invalid requests[0].addSheet: Já existe uma página chamada "Users". Insira outro nome.'
          )
        )

        await expect(adapter.addSheet({ title: 'Users' })).rejects.toThrow(
          SheetAlreadyExistsError
        )
        expect(mocks().get).toHaveBeenCalledTimes(2)
      })

      it('keeps the original error when the sheet is still not there', async () => {
        const failure = refusal(
          'Invalid requests[0].addSheet: gridProperties.rowCount must be positive'
        )
        mocks().batchUpdate.mockRejectedValue(failure)

        await expect(
          adapter.addSheet({ title: 'Users', rowCount: 0 })
        ).rejects.toBe(failure)
      })

      it('keeps the original error when the spreadsheet cannot be read again', async () => {
        const failure = refusal('Invalid requests[0].addSheet')
        mocks()
          .get.mockResolvedValueOnce(existingSheets)
          .mockRejectedValueOnce(new Error('network'))
        mocks().batchUpdate.mockRejectedValue(failure)

        await expect(adapter.addSheet({ title: 'Users' })).rejects.toBe(failure)
      })

      it('does not look again for errors that are not a refusal', async () => {
        const failure = refusal('The caller does not have permission', 403)
        mocks().batchUpdate.mockRejectedValue(failure)

        await expect(adapter.addSheet({ title: 'Users' })).rejects.toBe(failure)
        expect(mocks().get).toHaveBeenCalledTimes(1)
      })
    })
  })
})
