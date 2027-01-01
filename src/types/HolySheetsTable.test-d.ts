import { describe, expectTypeOf, it } from 'vitest'
import HolySheets, { DataTypes } from '@/index'
import type { Auth } from 'googleapis'
import type {
  CreatedSheet,
  CreatedSpreadsheet,
  CreateSheetOptions,
  CreateSpreadsheetOptions,
  HolySheetsCredentials,
  HolySheetsPublicTable,
  HolySheetsTable
} from '@/index'

// Type-level tests: this file is compiled, never run. It pins what a consumer
// can write against the published types, which the mixin composition used to
// hide (documented calls such as `reader.base<T>('x').findMany()` ran but did
// not compile).

interface User {
  name: string
  email: string
  age: number
}

const auth = {} as HolySheetsCredentials['auth']
const users = new HolySheets({ spreadsheetId: 'id', auth }).base<User>('Users')
const reader = HolySheets.public({ spreadsheetId: 'id' }).base<User>('Users')

describe('authenticated table', () => {
  it('is typed with the record passed to base()', () => {
    expectTypeOf(users).toEqualTypeOf<HolySheetsTable<User>>()
  })

  it('accepts a record type in the constructor', () => {
    expectTypeOf(
      new HolySheets<User>({ spreadsheetId: 'id', auth })
    ).toEqualTypeOf<HolySheetsTable<User>>()
  })

  it('resolves find methods to records', () => {
    expectTypeOf(users.findMany()).resolves.toEqualTypeOf<User[]>()
    expectTypeOf(users.findAll()).resolves.toEqualTypeOf<User[]>()
    expectTypeOf(users.findSlice({ slice: [0, 5] })).resolves.toEqualTypeOf<
      User[]
    >()
    expectTypeOf(users.findFirst()).resolves.toEqualTypeOf<User | undefined>()
    expectTypeOf(users.findUnique()).resolves.toEqualTypeOf<User | undefined>()
    expectTypeOf(users.findLast()).resolves.toEqualTypeOf<User | undefined>()
    expectTypeOf(users.findFirstOrThrow()).resolves.toEqualTypeOf<User>()
    expectTypeOf(users.findUniqueOrThrow()).resolves.toEqualTypeOf<User>()
  })

  it('resolves write methods to records', () => {
    expectTypeOf(
      users.insert({ data: [{ name: 'Ana', email: 'ana@example.com' }] })
    ).resolves.toEqualTypeOf<User[]>()
    expectTypeOf(
      users.updateMany({ where: { name: 'Ana' }, data: { age: 31 } })
    ).resolves.toEqualTypeOf<User[]>()
    expectTypeOf(
      users.updateFirstOrThrow({ where: { name: 'Ana' }, data: { age: 31 } })
    ).resolves.toEqualTypeOf<User>()
    expectTypeOf(
      users.deleteFirst({ where: { name: 'Ana' } }, { returnRecords: true })
    ).resolves.toEqualTypeOf<User | undefined>()
    expectTypeOf(
      users.clearMany({ where: { name: 'Ana' } })
    ).resolves.toEqualTypeOf<User[]>()
  })

  it('keeps the table type through defineSchema', () => {
    expectTypeOf(
      users.defineSchema([{ key: 'age', type: DataTypes.NUMBER }])
    ).toEqualTypeOf<HolySheetsTable<User>>()
  })

  it('creates sheets', () => {
    expectTypeOf(
      users.createSheet('Orders')
    ).resolves.toEqualTypeOf<CreatedSheet>()
    expectTypeOf(
      users.createSheet('Orders', {
        headers: ['id', 'total'],
        index: 0,
        rowCount: 100,
        columnCount: 5
      })
    ).resolves.toEqualTypeOf<CreatedSheet>()
    expectTypeOf<CreateSheetOptions['headers']>().toEqualTypeOf<
      readonly string[] | undefined
    >()
    // a column list declared once with `as const` can be passed as it is
    const columns = ['id', 'total'] as const
    expectTypeOf(
      users.createSheet('Orders', { headers: columns })
    ).resolves.toEqualTypeOf<CreatedSheet>()
    // @ts-expect-error a sheet needs a name
    void users.createSheet()
    // @ts-expect-error headers are column names
    void users.createSheet('Orders', { headers: [1, 2] })
  })

  it('rejects columns and filters that do not exist', () => {
    // @ts-expect-error unknown column in where
    void users.findMany({ where: { nmae: 'Ana' } })
    // @ts-expect-error unknown column in select
    void users.findMany({ select: ['nmae'] })
    // @ts-expect-error unknown filter
    void users.findMany({ where: { name: { like: 'An' } } })
    // @ts-expect-error unknown column in inserted data
    void users.insert({ data: [{ nmae: 'Ana' }] })
    // @ts-expect-error update without data
    void users.updateFirst({ where: { name: 'Ana' } })
    // @ts-expect-error findSlice without slice
    void users.findSlice({ where: { name: 'Ana' } })
  })
})

describe('createSpreadsheet', () => {
  it('resolves to the created spreadsheet', () => {
    expectTypeOf(
      HolySheets.createSpreadsheet({ auth, title: 'Shop' })
    ).resolves.toEqualTypeOf<CreatedSpreadsheet>()
    expectTypeOf(
      HolySheets.createSpreadsheet({
        auth,
        title: 'Shop',
        locale: 'pt_BR',
        timeZone: 'America/Sao_Paulo',
        sheets: [
          { name: 'Users', headers: ['id', 'name'] },
          { name: 'Log', rowCount: 100, columnCount: 5 }
        ]
      })
    ).resolves.toEqualTypeOf<CreatedSpreadsheet>()
    expectTypeOf<CreatedSpreadsheet['sheets']>().toEqualTypeOf<CreatedSheet[]>()
    expectTypeOf<CreatedSpreadsheet['spreadsheetId']>().toBeString()
  })

  it('accepts sheets declared once with `as const`', () => {
    const sheets = [{ name: 'Users', headers: ['id', 'name'] }] as const
    expectTypeOf(
      HolySheets.createSpreadsheet({ auth, title: 'Shop', sheets })
    ).resolves.toEqualTypeOf<CreatedSpreadsheet>()
  })

  it('needs credentials, a title and named sheets', () => {
    expectTypeOf<CreateSpreadsheetOptions>().toHaveProperty('auth')
    // @ts-expect-error no credentials
    void HolySheets.createSpreadsheet({ title: 'Shop' })
    // @ts-expect-error no title
    void HolySheets.createSpreadsheet({ auth })
    // @ts-expect-error a sheet needs a name
    void HolySheets.createSpreadsheet({ auth, title: 'x', sheets: [{}] })
    // it belongs to HolySheets itself, not to a table
    expectTypeOf(users).not.toHaveProperty('createSpreadsheet')
  })

  it('gives an ID that opens the new spreadsheet', async () => {
    const { spreadsheetId } = await HolySheets.createSpreadsheet({
      auth,
      title: 'Shop'
    })
    expectTypeOf(
      new HolySheets({ spreadsheetId, auth }).base<User>('Users')
    ).toEqualTypeOf<HolySheetsTable<User>>()
  })
})

describe('userAuth', () => {
  it('gives credentials that every authenticated call accepts', () => {
    expectTypeOf(HolySheets.userAuth()).toEqualTypeOf<Auth.OAuth2Client>()
    expectTypeOf(
      HolySheets.userAuth({ credentialsFile: './credentials.json' })
    ).toEqualTypeOf<Auth.OAuth2Client>()
    expectTypeOf(
      new HolySheets<User>({ spreadsheetId: 'id', auth: HolySheets.userAuth() })
    ).toEqualTypeOf<HolySheetsTable<User>>()
    expectTypeOf(
      HolySheets.createSpreadsheet({
        auth: HolySheets.userAuth(),
        title: 'Shop'
      })
    ).resolves.toEqualTypeOf<CreatedSpreadsheet>()
  })
})

describe('public table', () => {
  it('is typed with the record passed to base()', () => {
    expectTypeOf(reader).toEqualTypeOf<HolySheetsPublicTable<User>>()
  })

  it('resolves find methods to records', () => {
    expectTypeOf(reader.findMany()).resolves.toEqualTypeOf<User[]>()
    expectTypeOf(
      reader.findMany({ where: { age: { gte: 18 } }, select: ['name'] })
    ).resolves.toEqualTypeOf<User[]>()
    expectTypeOf(reader.findFirst()).resolves.toEqualTypeOf<User | undefined>()
    expectTypeOf(reader.findLastOrThrow()).resolves.toEqualTypeOf<User>()
  })

  it('has no write methods', () => {
    expectTypeOf(reader).not.toHaveProperty('insert')
    expectTypeOf(reader).not.toHaveProperty('updateMany')
    expectTypeOf(reader).not.toHaveProperty('deleteMany')
    expectTypeOf(reader).not.toHaveProperty('clearMany')
    expectTypeOf(reader).not.toHaveProperty('createSheet')
  })

  it('rejects columns that do not exist', () => {
    // @ts-expect-error unknown column in where
    void reader.findMany({ where: { nmae: 'Ana' } })
  })
})

describe('table without a record type', () => {
  it('accepts any column name', () => {
    const table = HolySheets.public({ spreadsheetId: 'id' }).base('Users')
    expectTypeOf(
      table.findMany({ where: { anything: 'x' }, select: ['whatever'] })
    ).resolves.toBeArray()
  })
})
