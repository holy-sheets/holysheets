import { readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { google } from 'googleapis'
import HolySheets from '@/index'
import { SheetAlreadyExistsError } from '@/errors/SheetAlreadyExistsError'

/**
 * End-to-end tests of createSpreadsheet against the real Google Sheets API.
 *
 * They create spreadsheet files in a real Drive, so they are skipped unless
 * asked for:
 *
 *   HOLYSHEETS_E2E_CREATE_SPREADSHEETS=1
 *
 * and they sign in with the first of these that is there:
 *
 *   HOLYSHEETS_E2E_ACCESS_TOKEN     an OAuth access token with the
 *                                   drive.file scope
 *   GOOGLE_APPLICATION_CREDENTIALS  path to a service account key file
 *   the sign-in saved by `holysheets login`
 *
 *   pnpm vitest run src/e2e
 *
 * Every spreadsheet the run creates has a name starting with
 * "holysheets e2e <run id>" and is moved to the trash at the end. Set
 * HOLYSHEETS_E2E_KEEP=1 to keep them for inspection. Nothing else in the
 * Drive is touched: the drive.file scope cannot even see it.
 */

const enabled = process.env.HOLYSHEETS_E2E_CREATE_SPREADSHEETS === '1'
const accessToken = process.env.HOLYSHEETS_E2E_ACCESS_TOKEN
const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS

function authFromEnvironment() {
  if (accessToken) {
    const client = new google.auth.OAuth2()
    client.setCredentials({ access_token: accessToken })
    return client
  }
  if (keyFile) {
    const key = JSON.parse(readFileSync(keyFile, 'utf8'))
    return new google.auth.JWT({
      email: key.client_email,
      key: key.private_key,
      scopes: ['https://www.googleapis.com/auth/drive.file']
    })
  }
  return HolySheets.userAuth()
}

describe.skipIf(!enabled)(
  'createSpreadsheet against the real Google Sheets API',
  { timeout: 60_000 },
  () => {
    const auth = enabled ? authFromEnvironment() : undefined
    const api = google.sheets({ version: 'v4', auth })
    const drive = google.drive({ version: 'v3', auth })
    const prefix = `holysheets e2e ${Date.now().toString(36)}`
    const title = (suffix: string) => `${prefix} ${suffix}`
    const createdIds: string[] = []

    const create = async (
      options: Omit<
        Parameters<typeof HolySheets.createSpreadsheet>[0],
        'auth' | 'title'
      > & { title: string }
    ) => {
      const created = await HolySheets.createSpreadsheet({
        ...options,
        auth: auth as never
      })
      createdIds.push(created.spreadsheetId)
      return created
    }

    const readBack = async (spreadsheetId: string) => {
      const { data } = await api.spreadsheets.get({
        spreadsheetId,
        fields:
          'spreadsheetId,spreadsheetUrl,properties(title,locale,timeZone),sheets(properties,data.rowData.values(effectiveValue,formattedValue))',
        includeGridData: true
      })
      return data
    }

    afterAll(async () => {
      if (!enabled || process.env.HOLYSHEETS_E2E_KEEP === '1') {
        return
      }
      const left: string[] = []
      for (const fileId of createdIds) {
        try {
          await drive.files.update({ fileId, requestBody: { trashed: true } })
        } catch {
          left.push(fileId)
        }
      }
      if (left.length > 0) {
        console.warn(
          `Could not move ${left.length} test spreadsheet(s) to the trash. Their names start with "${prefix}".`
        )
      }
    })

    it('creates a spreadsheet with its sheets and header rows', async () => {
      const created = await create({
        title: title('Shop'),
        sheets: [
          { name: 'Users', headers: ['id', 'name', 'email'] },
          { name: 'Orders', headers: ['id', 'total'] }
        ]
      })

      const real = await readBack(created.spreadsheetId)
      expect(created.spreadsheetId).toMatch(/^[A-Za-z0-9_-]{20,}$/)
      expect(created).toEqual({
        spreadsheetId: real.spreadsheetId,
        url: real.spreadsheetUrl,
        title: title('Shop'),
        sheets: [
          {
            sheetId: real.sheets?.[0].properties?.sheetId,
            title: 'Users',
            index: 0,
            rowCount: 1000,
            columnCount: 26,
            headers: ['id', 'name', 'email']
          },
          {
            sheetId: real.sheets?.[1].properties?.sheetId,
            title: 'Orders',
            index: 1,
            rowCount: 1000,
            columnCount: 26,
            headers: ['id', 'total']
          }
        ]
      })
      expect(created.url).toContain(created.spreadsheetId)
      expect(real.properties?.title).toBe(title('Shop'))
      expect(real.sheets?.map(sheet => sheet.properties?.title)).toEqual([
        'Users',
        'Orders'
      ])
      expect(
        real.sheets?.map(sheet =>
          sheet.data?.[0]?.rowData?.[0]?.values?.map(
            cell => cell.formattedValue
          )
        )
      ).toEqual([
        ['id', 'name', 'email'],
        ['id', 'total']
      ])
    })

    it('makes tables that take inserts, finds, updates and deletes', async () => {
      interface User {
        id: string
        name: string
      }
      const { spreadsheetId } = await create({
        title: title('Tables'),
        sheets: [{ name: 'Users', headers: ['id', 'name'] }]
      })
      const users = new HolySheets({
        spreadsheetId,
        auth: auth as never
      }).base<User>('Users')

      expect(await users.findMany()).toEqual([])
      await users.insert({
        data: [
          { id: '1', name: 'Alice' },
          { id: '2', name: 'Bob' },
          { id: '3', name: 'Carol' }
        ]
      })
      await users.updateFirst({
        where: { id: '2' },
        data: { name: 'Robert' }
      })
      await users.deleteFirst({ where: { id: '1' } })

      expect(await users.findMany()).toEqual([
        { id: '2', name: 'Robert' },
        { id: '3', name: 'Carol' }
      ])
    })

    it('stores headers as text, even when they look like numbers or formulas', async () => {
      const { spreadsheetId } = await create({
        title: title('Text'),
        sheets: [{ name: 'Text', headers: ['2024', '=1+1', ' padded ', '007'] }]
      })

      const cells =
        (await readBack(spreadsheetId)).sheets?.[0].data?.[0]?.rowData?.[0]
          ?.values ?? []
      expect(cells.map(cell => cell.effectiveValue)).toEqual([
        { stringValue: '2024' },
        { stringValue: '=1+1' },
        { stringValue: 'padded' },
        { stringValue: '007' }
      ])
      const headers = await new HolySheets({
        spreadsheetId,
        auth: auth as never
      })
        .base('Text')
        .getHeaders()
      expect(headers.map(column => column.header)).toEqual([
        '2024',
        '=1+1',
        'padded',
        '007'
      ])
    })

    it('reports the sheet Google makes when none is asked for', async () => {
      const created = await create({ title: title('Blank') })

      const real = await readBack(created.spreadsheetId)
      expect(real.sheets).toHaveLength(1)
      expect(created.sheets).toEqual([
        {
          sheetId: real.sheets?.[0].properties?.sheetId,
          title: real.sheets?.[0].properties?.title,
          index: 0,
          rowCount: 1000,
          columnCount: 26,
          headers: []
        }
      ])
      expect(created.sheets[0].title).not.toBe('')
    })

    it('sizes the grids as asked and widens them to fit the headers', async () => {
      const wide = Array.from({ length: 30 }, (_, i) => `column_${i + 1}`)

      const created = await create({
        title: title('Grids'),
        sheets: [
          { name: 'Small', headers: ['id'], rowCount: 50, columnCount: 5 },
          { name: 'Rows only', rowCount: 20 },
          { name: 'Columns only', columnCount: 3 },
          { name: 'Wide', headers: wide },
          { name: 'Too narrow', headers: wide, columnCount: 5 },
          { name: 'Narrow', headers: ['a', 'b', 'c', 'd'], columnCount: 2 }
        ]
      })

      expect(
        created.sheets.map(sheet => [
          sheet.title,
          sheet.rowCount,
          sheet.columnCount
        ])
      ).toEqual([
        ['Small', 50, 5],
        ['Rows only', 20, 26],
        ['Columns only', 1000, 3],
        ['Wide', 1000, 30],
        ['Too narrow', 1000, 30],
        ['Narrow', 1000, 4]
      ])
      const real = await readBack(created.spreadsheetId)
      expect(
        real.sheets?.map(sheet => [
          sheet.properties?.title,
          sheet.properties?.gridProperties?.rowCount,
          sheet.properties?.gridProperties?.columnCount
        ])
      ).toEqual(
        created.sheets.map(sheet => [
          sheet.title,
          sheet.rowCount,
          sheet.columnCount
        ])
      )
      expect(
        real.sheets?.[3].data?.[0]?.rowData?.[0]?.values?.map(
          cell => cell.formattedValue
        )
      ).toEqual(wide)
    })

    it('sets the locale and the time zone', async () => {
      const { spreadsheetId } = await create({
        title: title('Locale'),
        locale: 'pt_BR',
        timeZone: 'America/Sao_Paulo',
        sheets: [{ name: 'Dados', headers: ['id'] }]
      })

      expect((await readBack(spreadsheetId)).properties).toMatchObject({
        locale: 'pt_BR',
        timeZone: 'America/Sao_Paulo'
      })
    })

    it('takes more sheets afterwards with createSheet', async () => {
      const { spreadsheetId } = await create({
        title: title('More'),
        sheets: [{ name: 'Users', headers: ['id'] }]
      })
      const db = new HolySheets({ spreadsheetId, auth: auth as never })

      const orders = await db.createSheet('Orders', {
        headers: ['id', 'total']
      })

      expect(orders).toMatchObject({ title: 'Orders', index: 1 })
      await expect(db.createSheet('users')).rejects.toBeInstanceOf(
        SheetAlreadyExistsError
      )
    })

    it('agrees with Google that sheet names differing only in case clash', async () => {
      // What the check made before the request stands for.
      await expect(
        api.spreadsheets.create({
          requestBody: {
            properties: { title: title('Clash') },
            sheets: [
              { properties: { title: 'Users' } },
              { properties: { title: 'USERS' } }
            ]
          },
          fields: 'spreadsheetId'
        })
      ).rejects.toMatchObject({ status: 400 })
      await expect(
        HolySheets.createSpreadsheet({
          auth: auth as never,
          title: title('Clash'),
          sheets: [{ name: 'Users' }, { name: 'USERS' }]
        })
      ).rejects.toBeInstanceOf(SheetAlreadyExistsError)
    })
  }
)
