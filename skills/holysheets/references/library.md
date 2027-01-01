# holysheets library reference

Describes the versions after 2.5.2, with notes where 2.5.2 and earlier differ.
Where this file and the published docs disagree, this file describes what the
code does.

## Contents

- [Install](#install)
- [Public sheets: read-only, no credentials](#public-sheets-read-only-no-credentials)
- [Private sheets and writes](#private-sheets-and-writes)
- [Sign in as the user](#sign-in-as-the-user)
- [Create a spreadsheet](#create-a-spreadsheet)
- [Create a sheet with its columns](#create-a-sheet-with-its-columns)
- [Methods](#methods)
- [where, select and omit](#where-select-and-omit)
- [Typed values with a schema](#typed-values-with-a-schema)
- [TypeScript](#typescript)
- [Errors](#errors)
- [Behaviours to know](#behaviours-to-know)

## Install

```bash
npm install holysheets@latest googleapis@137.1.0
```

`googleapis` is a peer dependency pinned to exactly `137.1.0`; another version
makes the install fail with a peer conflict. The package ships ESM and CommonJS
builds. Examples here use ESM with top-level `await`.

`npm install` may end with a few "moderate severity" advisories. They come in
through the pinned `googleapis` (its `uuid` dependency, at the time of
writing) and npm has no fix to offer. Tell the user where they come from, and
do not run `npm audit fix --force`: it replaces `googleapis` and breaks the
pin.

## Public sheets: read-only, no credentials

The sheet must be shared as "Anyone with the link can view" or published to the
web.

```js
import HolySheets from 'holysheets'

const pokemon = HolySheets.public({
  spreadsheetId: '1E0NPuF242etl5WaEa1A5W90I2NjY5WSBE_0eSkHrZbY'
}).base('pokemon')

const dragons = await pokemon.findMany({
  where: { types: { contains: 'dragon' }, attack: { gte: 150 } },
  select: ['name', 'attack']
})
// [{ name: 'rayquaza', attack: '150' }, { name: 'zekrom', attack: '150' }]

const pikachu = await pokemon.findFirst({ where: { name: 'pikachu' } })
// one record, or undefined when nothing matches
```

Filters run on Google's side, so only the matching rows are downloaded. Only the
find methods exist on a public reader. There is no sorting or limit in either
mode: sort and slice the returned array in code.

`.base(tab, { headerRow: 2 })` reads the column names from another row.
`await table.getHeaders()` lists the columns as `{ header, column }`, where
`column` is the 0-based position. A public reader adds `type`, which is what
Google reports for the column (`string`, `number`, `boolean`, `date`); an
authenticated table does not.

## Private sheets and writes

Writing, and reading a sheet that is not public, needs a Google auth client.
The simplest is a service account:

1. In Google Cloud, enable the Google Sheets API, create a service account and
   download its JSON key.
2. Share the spreadsheet with the service account's `client_email`, as Editor
   if the code writes.
3. Keep the key file out of version control and pass its path through an
   environment variable.

```js
import { readFileSync } from 'node:fs'
import { google } from 'googleapis'
import HolySheets from 'holysheets'

const key = JSON.parse(
  readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')
)
const auth = new google.auth.JWT({
  email: key.client_email,
  key: key.private_key,
  scopes: ['https://www.googleapis.com/auth/spreadsheets']
})

const tasks = new HolySheets({
  spreadsheetId: process.env.SPREADSHEET_ID,
  auth
}).base('Tasks')

await tasks.insert({
  data: [{ id: '42', title: 'Write the docs', status: 'todo' }]
})

const open = await tasks.findMany({
  where: { status: { in: ['todo', 'doing'] } }
})

await tasks.updateUniqueOrThrow({
  where: { id: '42' },
  data: { status: 'done' }
})

await tasks.deleteUniqueOrThrow({ where: { id: '42' } })
```

An `OAuth2Client` works in place of the JWT client when the code acts on behalf
of a signed-in user.

## Sign in as the user

For code that runs on the user's own machine there is a way with no service
account and no key file (holysheets 2.7.0 or later): the user signs in to
Google in their browser and the library uses that sign-in.

The sign-in needs an OAuth client, and holysheets does not ship one yet. Until
it does, the user makes their own, in a Google Cloud project of theirs. It is
their step: relay it and wait, do not try to make one for them. What has to
exist (the console's menu names change, these three things do not):

1. A Google Cloud project with the **Google Sheets API** enabled.
2. The OAuth consent screen set up. While the app is in "Testing", the user's
   own Google account has to be on its list of test users.
3. An OAuth client of type **Desktop app**, with its JSON file downloaded. A
   client of type "Web application" is refused by `login`.

Then the user signs in with it:

```bash
npx -y holysheets@latest login --client-file <path to the client's JSON file>
```

Their browser opens on Google's consent page, and the command waits up to five
minutes (`--timeout <seconds>` changes that) for them to allow the access. It
then saves the sign-in under the user's config directory. From then on:

```js
import HolySheets from 'holysheets'

const auth = HolySheets.userAuth()
```

`userAuth()` is synchronous and returns an `OAuth2Client` that renews its own
access tokens. It can be passed as `auth` anywhere. It reads the sign-in from
the default place, from the path in `HOLYSHEETS_CREDENTIALS_FILE`, or from
`userAuth({ credentialsFile })`.

- **The login is the user's step.** It needs a person in front of a browser on
  the same machine. Ask them to run it, or run it with a timeout of at least
  five minutes and tell them a browser tab is waiting. With nobody there to
  click, do not start it. `--no-browser` prints the address instead of opening
  it.
- **The client is needed at every `login`, and only there.** The saved sign-in
  carries the client, so `userAuth()` needs neither the JSON file nor any
  environment variable when the code runs. The user should keep the file for
  the next login.
- **`01NOT_LOGGED_IN` means "log in", in two cases.** `userAuth()` throws
  `NotLoggedInError` when there is no saved sign-in, and also when the saved
  file cannot be used (the message then says so). Both are the cue to ask the
  user to run `login`, not something to work around. The message suggests a
  bare `npx holysheets login`; the user still has to add `--client-file`.
- **A sign-in can end on Google's side.** Google ends the sign-ins of a Cloud
  project that is still in "Testing" seven days after the consent, and the user
  can revoke one at any time. Google reports both as `invalid_grant`: when an
  error message carries that word, the fix is to run `login` again.
- **By default the sign-in reaches only the spreadsheets it creates** (the
  `drive.file` scope). Every other spreadsheet, the user's own included, is
  out of its reach. `login --scope spreadsheets` asks for all of the user's
  spreadsheets instead; suggest it only when the task needs an existing one.
- **Treat the saved file as a password.** Never read it, print it, copy it or
  commit it. `npx holysheets logout` revokes the access and removes the file.

## Create a spreadsheet

`HolySheets.createSpreadsheet` (2.7.0 or later) creates the file, its tabs and
their header rows in one request. It is called on `HolySheets` itself, since
there is no spreadsheet to open yet.

```js
import HolySheets from 'holysheets'

const auth = HolySheets.userAuth()

const created = await HolySheets.createSpreadsheet({
  auth,
  title: 'Shop',
  sheets: [
    { name: 'Users', headers: ['id', 'name', 'email'] },
    { name: 'Orders', headers: ['id', 'total'] }
  ]
})
// { spreadsheetId: '1AbC...', url: 'https://docs.google.com/spreadsheets/d/1AbC.../edit',
//   title: 'Shop',
//   sheets: [{ sheetId: 0, title: 'Users', index: 0, rowCount: 1000,
//              columnCount: 26, headers: ['id', 'name', 'email'] }, ...] }

const users = new HolySheets({
  spreadsheetId: created.spreadsheetId,
  auth
}).base('Users')
await users.insert({
  data: [{ id: '1', name: 'Alice', email: 'a@example.com' }]
})
```

- **The file belongs to the account behind `auth`.** Signed in as the user, it
  appears in their Drive. With a service account it belongs to the service
  account and the user does not see it, so prefer the user's sign-in here.
- **Every call creates another file**, even with the same title: there is no
  "already exists" error to catch, and no way to find a spreadsheet by its
  title later. The saved `spreadsheetId` is the only link to it, so a script
  that may run again follows the pattern below. Show the user the `url`.
- **Always name the sheets.** Without `sheets`, Google makes one empty tab
  named in the account's language (`Sheet1`, `Página1`, ...), with no header
  row.
- Per sheet: `name`, `headers`, `rowCount`, `columnCount` (the columns grow to
  fit the headers). For the file: `title`, and optionally `locale` (`'pt_BR'`)
  and `timeZone` (`'America/Sao_Paulo'`). Left out, Google chooses them: in one
  real run the locale followed the account's language and the time zone came
  back as `Etc/GMT`, so pass `timeZone` when dates and times matter.
- Two sheets with the same name, in any letter case, reject with
  `01SHEET_ALREADY_EXISTS`; empty or repeated headers with `02INVALID_HEADER`
  or `02DUPLICATE_HEADER`. Nothing is created in those cases.
- It does not share the file, move it to a folder or make it public.

A script that creates a spreadsheet is usually run more than once. Keep the ID
in a file next to the script, and write it before doing anything else with the
new spreadsheet:

```ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import HolySheets from 'holysheets'

interface Task {
  id: string
  title: string
  status: string
}
const seedTasks: Task[] = [{ id: '1', title: 'Write the docs', status: 'todo' }]

const auth = HolySheets.userAuth()
// Next to the script, so that it is found from any working directory.
const stateFile = fileURLToPath(new URL('./spreadsheet.json', import.meta.url))

let spreadsheetId: string
if (existsSync(stateFile)) {
  // A state file that cannot be read stops the script here, on purpose:
  // carrying on would create a second spreadsheet.
  const saved: unknown = JSON.parse(readFileSync(stateFile, 'utf8'))
  const id = (saved as { spreadsheetId?: unknown }).spreadsheetId
  if (typeof id !== 'string')
    throw new Error(`${stateFile} has no spreadsheetId`)
  spreadsheetId = id
} else {
  const created = await HolySheets.createSpreadsheet({
    auth,
    title: 'Tasks',
    sheets: [{ name: 'Tasks', headers: ['id', 'title', 'status'] }]
  })
  // Saved before anything else: a failure further down must not leave a
  // spreadsheet that the next run cannot find.
  writeFileSync(
    stateFile,
    JSON.stringify({ spreadsheetId: created.spreadsheetId, url: created.url })
  )
  spreadsheetId = created.spreadsheetId
}

const tasks = new HolySheets({ spreadsheetId, auth }).base<Task>('Tasks')
// Reading first also proves that the saved spreadsheet still opens.
const present = new Set((await tasks.findMany()).map(task => task.id))
const missing = seedTasks.filter(task => !present.has(task.id))
if (missing.length > 0) await tasks.insert({ data: missing })
```

When the saved spreadsheet no longer opens (deleted, or another account is
signed in), that first read rejects. Stop and tell the user; creating a
replacement on your own leaves them with two. Tell them not to delete the state
file either, for the same reason.

## Create a sheet with its columns

`insert` and the find methods need a tab whose first row holds the column
names. `createSheet` adds a tab and writes that row in one request. It needs
holysheets 2.6.0 or later; on an older version `db.createSheet` is not a
function, so upgrade the package.

```js
const db = new HolySheets({ spreadsheetId, auth })

const created = await db.createSheet('Tasks', {
  headers: ['id', 'title', 'status']
})
// { sheetId: 1837462951, title: 'Tasks', index: 1, rowCount: 1000,
//   columnCount: 26, headers: ['id', 'title', 'status'] }

const tasks = db.base('Tasks')
await tasks.insert({
  data: [{ id: '1', title: 'Write the docs', status: 'todo' }]
})
```

- `createSheet` does not move the instance to the new tab: call `.base(name)`
  afterwards.
- A tab with that name, in any letter case, rejects with
  `01SHEET_ALREADY_EXISTS` and nothing is changed.
- Empty or repeated headers reject before anything is sent
  (`02INVALID_HEADER`, `02DUPLICATE_HEADER`). Headers are stored as text.
- Other options: `index` (0-based position among the tabs), `rowCount` and
  `columnCount` (grid size; the columns grow to fit the headers).
- Without `headers` the tab is created empty, and `insert` on it fails with
  `02NO_HEADERS_FOUND`.

A setup script is usually run more than once, so make it safe to repeat: treat
an existing tab as done, and insert the seed rows only while the table is
still empty. A tab that has its header row and no records reads as an empty
array. When the user may have added rows of their own, compare by id instead,
as in the example under [Create a spreadsheet](#create-a-spreadsheet).

```ts
try {
  await db.createSheet('Tasks', { headers: ['id', 'title', 'status'] })
} catch (error) {
  if (codeOf(error) !== '01SHEET_ALREADY_EXISTS') throw error
}

const tasks = db.base<Task>('Tasks')
if ((await tasks.findMany()).length === 0) {
  await tasks.insert({ data: seedTasks })
}
```

`codeOf` is the small helper shown under [Errors](#errors).

What the library cannot do, so ask the user instead of trying:

- **Share a spreadsheet, or reach one the credentials cannot open.** For a
  service account, ask the user to share the spreadsheet with its
  `client_email` as Editor. To make a new spreadsheet instead, see
  [Create a spreadsheet](#create-a-spreadsheet).
- **Write a header row into a tab that already exists**, such as the empty
  first tab of a new spreadsheet. Create a new tab with `createSheet` and leave
  that one alone, or ask the user to type the column names into its first row.
- **Rename or delete a tab.**

## Methods

Each family has the same variants. `OrThrow` variants reject with
`RecordNotFoundError` when nothing matches.

| Variant  | Acts on                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------- |
| `Many`   | Every matching row                                                                             |
| `First`  | The first matching row                                                                         |
| `Last`   | The last matching row                                                                          |
| `Unique` | The single matching row. Rejects with `MultipleRecordsFoundForUniqueError` when several match. |
| `Slice`  | A range of the matches: `slice: [start, end]`. Not available on public readers.                |

| Family | Methods                                                                  | Options                            | Resolves to                                                                      |
| ------ | ------------------------------------------------------------------------ | ---------------------------------- | -------------------------------------------------------------------------------- |
| find   | `findMany`, `findFirst`, `findLast`, `findUnique`, `findSlice`           | `where`, `select`, `omit`          | Records. `Many` and `Slice` give an array, the others one record or `undefined`. |
| insert | `insert`                                                                 | `data: [record, ...]`              | Appends the rows after the last row.                                             |
| update | `updateMany`, `updateFirst`, `updateLast`, `updateUnique`                | `where`, `data: { column: value }` | The updated records.                                                             |
| delete | `deleteMany`, `deleteFirst`, `deleteLast`, `deleteUnique`, `deleteSlice` | `where`                            | Nothing useful, unless asked (below). Removes the rows; rows below move up.      |
| clear  | `clearMany`, `clearFirst`, `clearLast`, `clearUnique`, `clearSlice`      | `where`                            | Nothing useful, unless asked (below). Empties the cells and leaves a blank row.  |

Every method above also exists with `OrThrow` appended, except `insert`.

To get the affected records back from a delete or clear, pass
`{ returnRecords: true }` as the second argument:

```js
const removed = await tasks.deleteMany(
  { where: { status: 'done' } },
  { returnRecords: true }
)
```

Finds skip rows that are completely empty, so rows blanked by `clear` do not
come back as records.

## where, select and omit

```js
await table.findMany({
  where: {
    status: 'todo', // a bare string means equals
    priority: { gte: 3 }, // an object holds one or more operators
    title: { search: '^fix' }
  },
  select: ['id', 'title'] // or omit: ['notes'], never both
})
```

Conditions on different columns are combined with AND. There is no OR; use
`in`, or `search` with alternatives (`'^(todo|doing)$'`), or run two queries.

| Operator                             | Matches                                                   |
| ------------------------------------ | --------------------------------------------------------- |
| `equals`, `not`                      | The whole value. Case-sensitive.                          |
| `contains`, `startsWith`, `endsWith` | Part of the value. Case-sensitive.                        |
| `search`                             | A regular expression anywhere in the value. Ignores case. |
| `in`, `notIn`                        | Any or none of an array of values.                        |
| `lt`, `lte`, `gt`, `gte`             | Numeric comparison. The value must be a number.           |

Column names in `where`, `select` and `omit` are the header texts, exactly as
written in the sheet.

Write `equals`, `not`, `in` and `notIn` values as text, the way the sheet
shows them: `'150'` for a number and `'TRUE'` or `'FALSE'` for a checkbox
(`where: { is_legendary: 'TRUE' }`). An authenticated table compares these as
exact text, so the number `150` or the text `'true'` match nothing there. A
public reader is more lenient and accepts both.

## Typed values with a schema

Without a schema every value read from a sheet is a string, including numbers
(`'150'`) and checkboxes (`'TRUE'`, `'FALSE'`). A schema converts the listed
columns on read and validates them on insert.

```js
import HolySheets, { DataTypes } from 'holysheets'

const pokemon = HolySheets.public({ spreadsheetId })
  .base('pokemon')
  .defineSchema([
    { key: 'id', type: DataTypes.NUMBER },
    { key: 'name', type: DataTypes.STRING },
    { key: 'is_legendary', type: DataTypes.BOOLEAN }
  ])

await pokemon.findFirst({
  where: { name: 'mewtwo' },
  select: ['id', 'name', 'is_legendary']
})
// { id: 150, name: 'mewtwo', is_legendary: true }
```

Types are `STRING`, `NUMBER`, `BOOLEAN` and `DATE`. An entry can also carry
`nullable: true` (empty cells become `null` instead of an error), `as: 'name'`
(rename the key in the result), and for inserts `required` and `default`.
Columns left out of the schema stay strings. Sorting or summing a column that
is still a string gives wrong results (`'90' > '100'`), so declare it as a
number or convert it first.

## TypeScript

Give the row type to `.base<Row>('tab')`. `where`, `select`, `omit` and `data`
then accept only the row's columns, and results come back as `Row`:

```ts
import HolySheets from 'holysheets'

interface Pokemon {
  id: string
  name: string
  types: string
  attack: string
}

const pokemon = HolySheets.public({ spreadsheetId }).base<Pokemon>('pokemon')

const dragons = await pokemon.findMany({
  where: { types: { contains: 'dragon' }, attack: { gte: 150 } },
  select: ['name', 'attack']
})
// dragons: Pokemon[]

const pikachu = await pokemon.findFirst({ where: { name: 'pikachu' } })
// pikachu: Pokemon | undefined; findFirstOrThrow gives Pokemon
```

Declare the row's fields as `string` unless a schema converts them, and as
`string | null` for a column that has empty cells. `select` narrows what comes
back at runtime, but the result is still typed as the full row. Without a type
argument the table accepts any column name and its values are untyped.

A schema's keys are checked against the row type as well:

```ts
import HolySheets, { DataTypes } from 'holysheets'

interface Pokemon {
  name: string
  speed: number
  is_legendary: boolean
}

const pokemon = HolySheets.public({ spreadsheetId })
  .base<Pokemon>('pokemon')
  .defineSchema([
    { key: 'speed', type: DataTypes.NUMBER },
    { key: 'is_legendary', type: DataTypes.BOOLEAN }
  ])

const legendaries = await pokemon.findMany({
  where: { is_legendary: 'TRUE' },
  select: ['name', 'speed']
})
const fastest = legendaries.sort((a, b) => b.speed - a.speed).slice(0, 3)
```

To pass a table to a function, use the exported types
`HolySheetsPublicTable<Row>` (public reader) and `HolySheetsTable<Row>`
(authenticated). `WhereClause<Row>` and `RecordSchema<Row>` are exported too.

```ts
import type { HolySheetsTable } from 'holysheets'

async function closeTask(tasks: HolySheetsTable<Task>, id: string) {
  return tasks.updateUniqueOrThrow({ where: { id }, data: { status: 'done' } })
}
```

In 2.5.2 and earlier the declarations do not list these methods, so
`table.findMany(...)` is reported as TS2339 and `.base<Row>()` as TS2558 even
though both work at runtime. Upgrade the package rather than cast around it.

A project set up as ESM compiles and runs these examples with:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["node"]
  }
}
```

together with `"type": "module"` in `package.json` and the tools installed
(`npm install -D typescript tsx @types/node`). Check with `npx tsc --noEmit`
and run with `npx tsx script.ts`.

## Errors

The error classes are not exported, so `instanceof` is not available. Match on
`error.code`, which is stable; `error.name` is the class name in most cases but
not all.

| `error.code`                          | `error.name`                         | When                                                                                                                                                                   |
| ------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `03RECORD_NOT_FOUND`                  | `RecordNotFoundError`                | An `OrThrow` method matched nothing.                                                                                                                                   |
| `03MULTIPLE_RECORDS_FOUND_FOR_UNIQUE` | `MultipleRecordsFoundForUniqueError` | A `Unique` method matched several rows.                                                                                                                                |
| `01SHEET_NOT_FOUND`                   | `SheetNotFoundError`                 | The tab name does not exist.                                                                                                                                           |
| `01SHEET_ALREADY_EXISTS`              | `SheetAlreadyExistsError`            | `createSheet` was given the name of an existing tab, or `createSpreadsheet` the same name twice.                                                                       |
| `01NOT_LOGGED_IN`                     | `NotLoggedInError`                   | `HolySheets.userAuth()` found no saved sign-in, or one it cannot use. The user has to run `npx holysheets login`.                                                      |
| `01AUTHENTICATION_ERROR`              | `AuthenticationError`                | A read was refused and Google's message mentions authorization, such as a scope that is missing.                                                                       |
| `01FETCH_COLUMNS_ERROR`               | `HolySheetsError`                    | A read failed at Google for another reason: the spreadsheet is gone or out of reach, the sign-in has ended. The message is `Error getting values: ` and Google's text. |
| `02INVALID_WHERE`                     | `InvalidWhereValueError`             | Public mode: a non-numeric value for `lt`/`lte`/`gt`/`gte`, or a string holding both `'` and `"`.                                                                      |
| `02INVALID_WHERE_KEY`                 | `InvalidWhereError`                  | `where` names a column that is not in the header.                                                                                                                      |
| `02SCHEMA_TYPE_MISMATCH`              | `SchemaTypeMismatchError`            | A value does not fit the schema type, such as an empty cell in a non-nullable number column.                                                                           |

```ts
// In TypeScript a caught error is `unknown`, so read the code through a guard.
function codeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String(error.code)
  }
  return undefined
}

try {
  await tasks.updateUniqueOrThrow({ where: { id }, data: { status: 'done' } })
} catch (error) {
  if (codeOf(error) === '03RECORD_NOT_FOUND') {
    // no task with that id
  } else {
    throw error
  }
}
```

Failures that Google reports are not all coded. A write that Google refuses
rejects with a plain `Error` and no `code`: the message starts with
`Error appending values:`, `Error updating values:`, `Error clearing values:`
or `Error deleting rows:`, followed by Google's text, which may be in the
account's language. `createSpreadsheet` passes Google's own error through
unchanged. So branch on the codes above, and for the rest show the user the
message.

When logging an error from an authenticated call, print `error.message` and
`error.code` only. Errors that come from Google carry the request with its
`Authorization` header.

## Behaviours to know

- **`.base()` changes the instance.** It sets the tab on the object and returns
  that object. Two variables made from the same instance are the same table:

  ```js
  const db = new HolySheets({ spreadsheetId, auth })
  const users = db.base('Users')
  const orders = db.base('Orders') // users now reads Orders as well
  ```

  Make one instance per tab instead:
  `const users = new HolySheets({ spreadsheetId, auth }).base('Users')`.

- **Results are plain records.** The docs mention `result.data`,
  `result.metadata` and `{ includeMetadata: true }`. The option is accepted and
  ignored, and results have no wrapper.
- **An unknown column in `where` is rejected** with the `02INVALID_WHERE_KEY`
  error, and with a row type it does not compile. Through 2.5.2 a public reader
  ignored it and returned every row. An unknown column in `select` still yields
  records without that key.
- **`insert` and `update` store every value as text**, numbers included. A
  schema with `DataTypes.NUMBER` accepts a number in `data` and returns a number
  when the row is read back, but the cell itself holds `'5'`: a formula such as
  `SUM` written in the sheet sees text, and sorting in the Sheets UI is
  alphabetical.
- **`Unique` and `OrThrow` checks run before a write** (from 2.5.2). When they
  reject, the sheet has not been touched. Earlier versions wrote first.
- **Writes are immediate and separate.** There are no transactions, no undo,
  and two processes writing to the same rows can overwrite each other. Rows are
  found by filter at the moment of the call, not by a stable row id, so give
  each record an id column and filter on it.
- **Every call is a network request**, and Google limits requests per minute.
  Fetch a set of rows once with `findMany` instead of calling `findFirst` in a
  loop.
