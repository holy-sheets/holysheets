import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DuplicatedHeaderError } from '@/errors/DuplicatedHeaderError'
import { ErrorCodes } from '@/errors/ErrorCodes'
import { HolySheetsError } from '@/errors/HolySheetsError'
import { InvalidHeaderError } from '@/errors/InvalidHeaderError'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'
import { createSpreadsheet } from '@/services/google-sheets/createSpreadsheet'

const { create, sheetsFactory } = vi.hoisted(() => {
  const create = vi.fn()
  return {
    create,
    sheetsFactory: vi.fn(() => ({ spreadsheets: { create } }))
  }
})

vi.mock('googleapis', () => ({
  google: { sheets: sheetsFactory }
}))

const auth = { the: 'credentials' } as never
const text = (value: string) => ({ userEnteredValue: { stringValue: value } })

describe('createSpreadsheet', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    create.mockResolvedValue({
      data: {
        spreadsheetId: 'new-id',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/new-id/edit',
        properties: { title: 'Tasks' },
        sheets: [
          {
            properties: {
              sheetId: 0,
              title: 'Tasks',
              index: 0,
              gridProperties: { rowCount: 1000, columnCount: 26 }
            }
          },
          {
            properties: {
              sheetId: 731,
              title: 'People',
              index: 1,
              gridProperties: { rowCount: 50, columnCount: 4 }
            }
          }
        ]
      }
    })
  })

  it('creates the file, its sheets and their header rows in one request', async () => {
    const created = await createSpreadsheet({
      auth,
      title: 'Tasks',
      sheets: [
        { name: 'Tasks', headers: ['id', ' title ', 'done'] },
        { name: 'People', headers: ['name'], rowCount: 50, columnCount: 4 }
      ]
    })

    expect(sheetsFactory).toHaveBeenCalledWith({ version: 'v4', auth })
    expect(create).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalledWith({
      requestBody: {
        properties: { title: 'Tasks' },
        sheets: [
          {
            properties: { title: 'Tasks' },
            data: [
              {
                startRow: 0,
                startColumn: 0,
                rowData: [{ values: [text('id'), text('title'), text('done')] }]
              }
            ]
          },
          {
            properties: {
              title: 'People',
              gridProperties: { rowCount: 50, columnCount: 4 }
            },
            data: [
              {
                startRow: 0,
                startColumn: 0,
                rowData: [{ values: [text('name')] }]
              }
            ]
          }
        ]
      },
      fields: 'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties'
    })
    expect(created).toEqual({
      spreadsheetId: 'new-id',
      url: 'https://docs.google.com/spreadsheets/d/new-id/edit',
      title: 'Tasks',
      sheets: [
        {
          sheetId: 0,
          title: 'Tasks',
          index: 0,
          rowCount: 1000,
          columnCount: 26,
          headers: ['id', 'title', 'done']
        },
        {
          sheetId: 731,
          title: 'People',
          index: 1,
          rowCount: 50,
          columnCount: 4,
          headers: ['name']
        }
      ]
    })
  })

  it('stores headers as text, whatever they look like', async () => {
    await createSpreadsheet({
      auth,
      title: 'Tasks',
      sheets: [{ name: 'Tasks', headers: ['2024', '=1+1', '007'] }]
    })

    const [row] = create.mock.calls[0][0].requestBody.sheets[0].data[0].rowData
    expect(row.values).toEqual([text('2024'), text('=1+1'), text('007')])
  })

  it('leaves the sheets to Google when none are given', async () => {
    create.mockResolvedValue({
      data: {
        spreadsheetId: 'new-id',
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/new-id/edit',
        properties: { title: 'Empty' },
        sheets: [
          {
            properties: {
              sheetId: 0,
              title: 'Página1',
              index: 0,
              gridProperties: { rowCount: 1000, columnCount: 26 }
            }
          }
        ]
      }
    })

    const created = await createSpreadsheet({ auth, title: 'Empty' })

    expect(create.mock.calls[0][0].requestBody).toEqual({
      properties: { title: 'Empty' }
    })
    expect(created.sheets).toEqual([
      {
        sheetId: 0,
        title: 'Página1',
        index: 0,
        rowCount: 1000,
        columnCount: 26,
        headers: []
      }
    ])
  })

  it('sends the locale and the time zone when they are given', async () => {
    await createSpreadsheet({
      auth,
      title: 'Tasks',
      locale: 'pt_BR',
      timeZone: 'America/Sao_Paulo'
    })

    expect(create.mock.calls[0][0].requestBody.properties).toEqual({
      title: 'Tasks',
      locale: 'pt_BR',
      timeZone: 'America/Sao_Paulo'
    })
  })

  it('creates a sheet without a header row when it has no headers', async () => {
    await createSpreadsheet({
      auth,
      title: 'Tasks',
      sheets: [{ name: 'Notes' }, { name: 'Log', headers: [] }]
    })

    expect(create.mock.calls[0][0].requestBody.sheets).toEqual([
      { properties: { title: 'Notes' } },
      { properties: { title: 'Log' } }
    ])
  })

  it('sizes the grid only as far as it was asked to', async () => {
    await createSpreadsheet({
      auth,
      title: 'Tasks',
      sheets: [
        { name: 'Rows', rowCount: 10 },
        { name: 'Columns', columnCount: 3 }
      ]
    })

    const [rows, columns] = create.mock.calls[0][0].requestBody.sheets
    expect(rows.properties.gridProperties).toEqual({ rowCount: 10 })
    expect(columns.properties.gridProperties).toEqual({ columnCount: 3 })
  })

  it('widens the grid to fit more headers than the default 26 columns', async () => {
    const headers = Array.from({ length: 30 }, (_, i) => `column_${i + 1}`)

    await createSpreadsheet({
      auth,
      title: 'Wide',
      sheets: [
        { name: 'Default', headers },
        { name: 'Narrow', headers, columnCount: 5 },
        { name: 'Wider', headers, columnCount: 40 },
        { name: 'Fits', headers: headers.slice(0, 26) }
      ]
    })

    const sheets = create.mock.calls[0][0].requestBody.sheets
    expect(sheets[0].properties.gridProperties).toEqual({ columnCount: 30 })
    expect(sheets[1].properties.gridProperties).toEqual({ columnCount: 30 })
    expect(sheets[2].properties.gridProperties).toEqual({ columnCount: 40 })
    expect(sheets[3].properties).toEqual({ title: 'Fits' })
  })

  it('never makes a grid narrower than its header row', async () => {
    await createSpreadsheet({
      auth,
      title: 'Narrow',
      sheets: [
        {
          name: 'Asked for 3',
          headers: ['a', 'b', 'c', 'd', 'e'],
          columnCount: 3
        },
        {
          name: 'Asked for 5',
          headers: ['a', 'b', 'c', 'd', 'e'],
          columnCount: 5
        },
        { name: 'Not asked', headers: ['a', 'b', 'c', 'd', 'e'] }
      ]
    })

    const sheets = create.mock.calls[0][0].requestBody.sheets
    expect(sheets[0].properties.gridProperties).toEqual({ columnCount: 5 })
    expect(sheets[1].properties.gridProperties).toEqual({ columnCount: 5 })
    expect(sheets[2].properties).toEqual({ title: 'Not asked' })
  })

  it.each([
    [
      'two sheets with the same name',
      [{ name: 'Tasks' }, { name: 'Tasks' }],
      SheetAlreadyExistsError
    ],
    [
      'two sheets whose names differ only in case',
      [{ name: 'Tasks' }, { name: 'TASKS' }],
      SheetAlreadyExistsError
    ],
    [
      'an empty header',
      [{ name: 'Tasks', headers: ['id', ' '] }],
      InvalidHeaderError
    ],
    [
      'a repeated header',
      [{ name: 'Tasks', headers: ['id', 'id'] }],
      DuplicatedHeaderError
    ]
  ])('rejects %s before calling Google', async (_, sheets, error) => {
    await expect(
      createSpreadsheet({ auth, title: 'Tasks', sheets })
    ).rejects.toBeInstanceOf(error)
    expect(create).not.toHaveBeenCalled()
  })

  it('accepts the same header in two different sheets', async () => {
    await expect(
      createSpreadsheet({
        auth,
        title: 'Tasks',
        sheets: [
          { name: 'Tasks', headers: ['id'] },
          { name: 'People', headers: ['id'] }
        ]
      })
    ).resolves.toBeDefined()
  })

  it('passes on what Google answers when it refuses', async () => {
    const refusal = Object.assign(
      new Error('The caller does not have permission'),
      {
        status: 403
      }
    )
    create.mockRejectedValue(refusal)

    await expect(createSpreadsheet({ auth, title: 'Tasks' })).rejects.toBe(
      refusal
    )
  })

  it('fails when Google answers without the ID of the spreadsheet', async () => {
    create.mockResolvedValue({
      data: { spreadsheetUrl: 'https://docs.google.com/spreadsheets/d//edit' }
    })

    const failure = await createSpreadsheet({ auth, title: 'Tasks' }).catch(
      (error: unknown) => error
    )

    expect(failure).toBeInstanceOf(HolySheetsError)
    expect(failure).toMatchObject({ code: ErrorCodes.UNKNOWN_ERROR })
  })

  it('uses the API client it is given', async () => {
    const own = vi.fn().mockResolvedValue({ data: { spreadsheetId: 'own-id' } })

    const created = await createSpreadsheet(
      { auth, title: 'Tasks', sheets: [{ name: 'Tasks', headers: ['id'] }] },
      { spreadsheets: { create: own } } as never
    )

    expect(own).toHaveBeenCalledTimes(1)
    expect(sheetsFactory).not.toHaveBeenCalled()
    // An answer without the fields that were asked for is not made up.
    expect(created).toEqual({
      spreadsheetId: 'own-id',
      url: '',
      title: 'Tasks',
      sheets: []
    })
  })

  it('fills in what Google leaves out of a sheet', async () => {
    create.mockResolvedValue({
      data: { spreadsheetId: 'new-id', sheets: [{}, { properties: {} }, {}] }
    })

    const created = await createSpreadsheet({
      auth,
      title: 'Tasks',
      sheets: [{ name: 'Tasks', headers: ['id'] }, { name: 'People' }]
    })

    expect(created.sheets).toEqual([
      {
        sheetId: 0,
        title: 'Tasks',
        index: 0,
        rowCount: 0,
        columnCount: 0,
        headers: ['id']
      },
      {
        sheetId: 0,
        title: 'People',
        index: 1,
        rowCount: 0,
        columnCount: 0,
        headers: []
      },
      {
        sheetId: 0,
        title: '',
        index: 2,
        rowCount: 0,
        columnCount: 0,
        headers: []
      }
    ])
  })
})
