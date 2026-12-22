import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { google, sheets_v4 } from 'googleapis'
import HolySheets from '@/index'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'
import { NoHeadersError } from '@/errors/NoHeadersError'
import { GoogleSheetsAdapter } from '@/services/google-sheets/adapter/GoogleSheetsAdapter'

/**
 * End-to-end tests of createSheet against the real Google Sheets API.
 *
 * They are skipped unless a spreadsheet and credentials are given:
 *
 *   HOLYSHEETS_E2E_SPREADSHEET_ID   a spreadsheet the credentials can edit
 *   GOOGLE_APPLICATION_CREDENTIALS  path to a service account key file, or
 *   HOLYSHEETS_E2E_ACCESS_TOKEN     an OAuth access token with the
 *                                   spreadsheets scope
 *
 *   pnpm vitest run src/e2e
 *
 * Every sheet the run creates has a name starting with "e2e <run id>" and is
 * deleted at the end. Set HOLYSHEETS_E2E_KEEP=1 to keep them for inspection.
 * Nothing else in the spreadsheet is touched.
 */

const spreadsheetId = process.env.HOLYSHEETS_E2E_SPREADSHEET_ID ?? ''
const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS
const accessToken = process.env.HOLYSHEETS_E2E_ACCESS_TOKEN
const enabled = spreadsheetId !== '' && Boolean(keyFile ?? accessToken)

function authFromEnvironment() {
  if (accessToken) {
    const client = new google.auth.OAuth2()
    client.setCredentials({ access_token: accessToken })
    return client
  }
  const key = JSON.parse(readFileSync(keyFile as string, 'utf8'))
  return new google.auth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  })
}

describe.skipIf(!enabled)(
  'createSheet against the real Google Sheets API',
  { timeout: 60_000 },
  () => {
    const auth = enabled ? authFromEnvironment() : undefined
    const api = google.sheets({ version: 'v4', auth })
    const prefix = `e2e ${Date.now().toString(36)}`
    const name = (suffix: string) => `${prefix} ${suffix}`
    const open = () => new HolySheets({ spreadsheetId, auth: auth as never })

    const sheetProperties = async (): Promise<
      sheets_v4.Schema$SheetProperties[]
    > => {
      const { data } = await api.spreadsheets.get({
        spreadsheetId,
        fields: 'sheets.properties'
      })
      return (data.sheets ?? []).map(sheet => sheet.properties ?? {})
    }

    const titles = async () => (await sheetProperties()).map(p => p.title)

    const firstRowCells = async (title: string) => {
      const { data } = await api.spreadsheets.get({
        spreadsheetId,
        ranges: [`'${title}'!1:1`],
        fields: 'sheets.data.rowData.values(effectiveValue,formattedValue)'
      })
      return data.sheets?.[0]?.data?.[0]?.rowData?.[0]?.values ?? []
    }

    const values = async (title: string) => {
      const { data } = await api.spreadsheets.values.get({
        spreadsheetId,
        range: `'${title}'`
      })
      return data.values ?? []
    }

    afterAll(async () => {
      if (!enabled || process.env.HOLYSHEETS_E2E_KEEP === '1') {
        return
      }
      const requests = (await sheetProperties())
        .filter(sheet => sheet.title?.startsWith(prefix))
        .map(sheet => ({ deleteSheet: { sheetId: sheet.sheetId } }))
      if (requests.length > 0) {
        await api.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: { requests }
        })
      }
    })

    it('creates a sheet with its header row and reports what was created', async () => {
      const before = await titles()

      const created = await open().createSheet(name('Users'), {
        headers: ['id', 'name', 'email']
      })

      const sheet = (await sheetProperties()).find(
        candidate => candidate.title === name('Users')
      )
      expect(sheet).toBeDefined()
      expect(created).toEqual({
        sheetId: sheet?.sheetId,
        title: name('Users'),
        index: sheet?.index,
        rowCount: 1000,
        columnCount: 26,
        headers: ['id', 'name', 'email']
      })
      expect(created.index).toBe(before.length)
      expect(await titles()).toEqual([...before, name('Users')])
      expect(await values(name('Users'))).toEqual([['id', 'name', 'email']])
    })

    it('makes a table that takes inserts, finds, updates and deletes', async () => {
      interface User {
        id: string
        name: string
        email: string
      }
      const users = open().base<User>(name('Users'))

      await users.insert({
        data: [
          { id: '1', name: 'Alice', email: 'alice@example.com' },
          { id: '2', name: 'Bob', email: 'bob@example.com' },
          { id: '3', name: 'Carol', email: 'carol@example.com' }
        ]
      })
      expect(await users.findMany()).toHaveLength(3)
      expect(await users.findFirst({ where: { name: 'Bob' } })).toEqual({
        id: '2',
        name: 'Bob',
        email: 'bob@example.com'
      })

      await users.updateFirst({
        where: { id: '2' },
        data: { email: 'robert@example.com' }
      })
      await users.deleteMany({ where: { id: '1' } })

      expect(await values(name('Users'))).toEqual([
        ['id', 'name', 'email'],
        ['2', 'Bob', 'robert@example.com'],
        ['3', 'Carol', 'carol@example.com']
      ])
    })

    it('stores headers as text, even when they look like numbers or formulas', async () => {
      await open().createSheet(name('Text'), {
        headers: ['2024', '=1+1', ' padded ', '007']
      })

      const cells = await firstRowCells(name('Text'))
      expect(cells.map(cell => cell.effectiveValue)).toEqual([
        { stringValue: '2024' },
        { stringValue: '=1+1' },
        { stringValue: 'padded' },
        { stringValue: '007' }
      ])
      expect(await open().base(name('Text')).getHeaders()).toEqual([
        { header: '2024', column: 0 },
        { header: '=1+1', column: 1 },
        { header: 'padded', column: 2 },
        { header: '007', column: 3 }
      ])
    })

    it.each([
      ['the same name', (title: string) => title],
      ['lower case', (title: string) => title.toLowerCase()],
      ['upper case', (title: string) => title.toUpperCase()]
    ])(
      'rejects an existing name in %s and changes nothing',
      async (_, vary) => {
        const before = await sheetProperties()

        await expect(
          open().createSheet(vary(name('Users')), { headers: ['other'] })
        ).rejects.toThrow(SheetAlreadyExistsError)

        expect(await sheetProperties()).toEqual(before)
        expect((await values(name('Users')))[0]).toEqual([
          'id',
          'name',
          'email'
        ])
      }
    )

    it('agrees with Google about names that differ only in case', async () => {
      await open().createSheet(name('Ação'), { headers: ['id'] })

      // Sent without the library's own check: Google itself must refuse,
      // for plain and for accented letters.
      for (const title of [name('Users'), name('Ação')]) {
        await expect(
          api.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: {
              requests: [
                { addSheet: { properties: { title: title.toUpperCase() } } }
              ]
            }
          })
        ).rejects.toMatchObject({ status: 400 })
      }
    })

    it('reports a sheet that appears between the check and the request', async () => {
      // The first read of the spreadsheet is what a second writer saw just
      // before the sheet was created, so the library's own check passes and
      // the refusal comes from Google, in the spreadsheet's language.
      const realGet = api.spreadsheets.get.bind(api.spreadsheets)
      let reads = 0
      const staleSpreadsheets = Object.assign(Object.create(api.spreadsheets), {
        get: async (params: sheets_v4.Params$Resource$Spreadsheets$Get) => {
          const response = await realGet(params)
          reads += 1
          if (reads > 1) {
            return response
          }
          return {
            ...response,
            data: {
              ...response.data,
              sheets: (response.data.sheets ?? []).filter(
                sheet => sheet.properties?.title !== name('Users')
              )
            }
          }
        }
      })
      const adapter = new GoogleSheetsAdapter(
        { spreadsheetId, auth: auth as never },
        { ...api, spreadsheets: staleSpreadsheets } as sheets_v4.Sheets
      )
      const before = await sheetProperties()

      await expect(
        adapter.addSheet({ title: name('Users'), headers: ['other'] })
      ).rejects.toThrow(SheetAlreadyExistsError)

      expect(reads).toBe(2)
      expect(await sheetProperties()).toEqual(before)
    })

    it('widens the grid to fit more headers than the default 26 columns', async () => {
      const headers = Array.from({ length: 30 }, (_, i) => `column_${i + 1}`)

      const created = await open().createSheet(name('Wide'), { headers })

      expect(created.columnCount).toBe(30)
      expect(await values(name('Wide'))).toEqual([headers])
      expect(await open().base(name('Wide')).getHeaders()).toHaveLength(30)
    })

    it('places the sheet at the requested position with the requested size', async () => {
      const created = await open().createSheet(name('First'), {
        headers: ['id'],
        index: 0,
        rowCount: 50,
        columnCount: 5
      })

      expect(created).toMatchObject({ index: 0, rowCount: 50, columnCount: 5 })
      const [first] = await sheetProperties()
      expect(first).toMatchObject({
        title: name('First'),
        index: 0,
        gridProperties: { rowCount: 50, columnCount: 5 }
      })
    })

    it('creates an empty sheet when no headers are given', async () => {
      const created = await open().createSheet(name('Empty'))

      expect(created.headers).toEqual([])
      expect(await values(name('Empty'))).toEqual([])
      await expect(
        open()
          .base(name('Empty'))
          .insert({ data: [{ text: 'hello' }] })
      ).rejects.toThrow(NoHeadersError)
    })

    it('relies on Google applying the sheet and its headers together or not at all', async () => {
      const before = await titles()

      // The same two requests createSheet sends, with a header row that
      // cannot fit: the second request fails, so the first must not apply.
      const sheetId = 2_000_000_000 + Math.floor(Math.random() * 100_000)
      const attempt = api.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  sheetId,
                  title: name('Never'),
                  gridProperties: { columnCount: 2 }
                }
              }
            },
            {
              updateCells: {
                start: { sheetId, rowIndex: 0, columnIndex: 0 },
                rows: [
                  {
                    values: ['a', 'b', 'c'].map(stringValue => ({
                      userEnteredValue: { stringValue }
                    }))
                  }
                ],
                fields: 'userEnteredValue'
              }
            }
          ]
        }
      })

      await expect(attempt).rejects.toThrow()
      expect(await titles()).toEqual(before)
    })
  }
)
