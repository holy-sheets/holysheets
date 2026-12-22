import { describe, it, expect, vi } from 'vitest'
import HolySheets from '@/index'
import type { RecordSchema, DataTypes } from '@/types/RecordSchema.types'
import type { HolySheetsCredentials } from '@/services/google-sheets/types/credentials.type'
import { InvalidHeaderError } from '@/errors/InvalidHeaderError'
import { DuplicatedHeaderError } from '@/errors/DuplicatedHeaderError'

// Dummy record and credentials for tests
interface DummyRecord {
  id: number
  name?: string
}

const dummyCredentials: HolySheetsCredentials = {
  spreadsheetId: 'dummy-spreadsheet-id',
  auth: {} as any
}

describe('HolySheets Base', () => {
  it('base() should set up the sheet and headerRow correctly', () => {
    const instance = new HolySheets<DummyRecord>(dummyCredentials)
    instance.base('MinhaSheet', { headerRow: 3 })
    expect(instance.sheet).toBe('MinhaSheet')
    expect(instance.headerRow).toBe(3)
  })

  it('defineSchema() should store the schema in the instance', () => {
    const instance = new HolySheets<DummyRecord>(dummyCredentials)
    const dummySchema: RecordSchema<DummyRecord> = [
      { key: 'id', dataType: 'number' as DataTypes },
      { key: 'name', dataType: 'string' as DataTypes }
    ]
    instance.defineSchema(dummySchema)
    expect(instance['schema']).toEqual(dummySchema)
  })

  it('getHeaders() should return the header columns correctly', async () => {
    const instance = new HolySheets<DummyRecord>(dummyCredentials)
    instance.base('MinhaSheet', { headerRow: 2 })
    const dummyHeaders = [
      { name: 'id', column: 'A' },
      { name: 'name', column: 'B' }
    ]
    // Substitute headerService.getHeaders with a fake implementation
    instance['headerService'].getHeaders = vi
      .fn()
      .mockResolvedValue(dummyHeaders)

    const headers = await instance.getHeaders()
    expect(headers).toEqual(dummyHeaders)
    expect(instance['headerService'].getHeaders).toHaveBeenCalledWith(
      dummyCredentials.spreadsheetId,
      'MinhaSheet',
      2
    )
  })

  describe('createSheet()', () => {
    const created = {
      sheetId: 123,
      title: 'Users',
      index: 1,
      gridProperties: { rowCount: 1000, columnCount: 26 }
    }

    const setup = () => {
      const instance = new HolySheets<DummyRecord>(dummyCredentials)
      const addSheet = vi.fn().mockResolvedValue(created)
      instance.sheets.addSheet = addSheet
      return { instance, addSheet }
    }

    it('asks the adapter for the sheet and describes what was created', async () => {
      const { instance, addSheet } = setup()

      const result = await instance.createSheet('Users', {
        headers: ['id', 'name'],
        index: 1,
        rowCount: 1000,
        columnCount: 26
      })

      expect(addSheet).toHaveBeenCalledWith({
        title: 'Users',
        headers: ['id', 'name'],
        index: 1,
        rowCount: 1000,
        columnCount: 26
      })
      expect(result).toEqual({
        sheetId: 123,
        title: 'Users',
        index: 1,
        rowCount: 1000,
        columnCount: 26,
        headers: ['id', 'name']
      })
    })

    it('creates a sheet without headers when none are given', async () => {
      const { instance, addSheet } = setup()

      const result = await instance.createSheet('Users')

      expect(addSheet).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Users', headers: [] })
      )
      expect(result.headers).toEqual([])
    })

    it('trims headers, as reading a header row does', async () => {
      const { instance, addSheet } = setup()

      const result = await instance.createSheet('Users', {
        headers: [' id ', 'name\t']
      })

      expect(addSheet.mock.calls[0][0].headers).toEqual(['id', 'name'])
      expect(result.headers).toEqual(['id', 'name'])
    })

    it.each([[['id', '']], [['id', '   ']]])(
      'rejects an empty header before calling the API: %j',
      async headers => {
        const { instance, addSheet } = setup()

        await expect(
          instance.createSheet('Users', { headers })
        ).rejects.toThrow(InvalidHeaderError)
        expect(addSheet).not.toHaveBeenCalled()
      }
    )

    it('rejects a repeated header before calling the API', async () => {
      const { instance, addSheet } = setup()

      await expect(
        instance.createSheet('Users', { headers: ['id', 'name', ' id'] })
      ).rejects.toThrow(DuplicatedHeaderError)
      expect(addSheet).not.toHaveBeenCalled()
    })

    it('keeps the instance on the sheet it was pointing at', async () => {
      const { instance } = setup()
      instance.base('Orders')

      await instance.createSheet('Users', { headers: ['id'] })

      expect(instance.sheet).toBe('Orders')
    })

    it('forgets cached headers of a sheet with that name', async () => {
      const { instance } = setup()
      const clearCache = vi.spyOn(instance['headerService'], 'clearCache')

      await instance.createSheet('Users', { headers: ['id'] })

      expect(clearCache).toHaveBeenCalledWith(
        dummyCredentials.spreadsheetId,
        'Users'
      )
    })
  })
})
