---
name: holysheets
description: Read and edit Google Sheets as database tables with the holysheets npm package. Its CLI queries any publicly shared Google Sheet with filters and no credentials (`npx holysheets read ...`); its TypeScript/JavaScript library adds Prisma-style find, insert, update and delete, and can create a spreadsheet or a tab with its columns. Use this skill whenever the user gives a Google Sheets link or spreadsheet ID and wants rows looked up, filtered, counted, summarized or exported to JSON or CSV; whenever code imports or mentions `holysheets`; whenever someone wants a new Google Sheet created to hold data; and whenever someone wants a Google Sheet to act as a small database, CMS or data source for a Node app, even if they never name the package.
---

# HolySheets

holysheets treats one tab of a Google Sheet as a table: the header row names the
columns and every row below it is a record.

## Pick the tool

| Task                                                               | Use                                   |
| ------------------------------------------------------------------ | ------------------------------------- |
| Look at or pull data from a sheet shared as "Anyone with the link" | The CLI. Nothing to set up.           |
| Read a public sheet from application code                          | `HolySheets.public()`                 |
| Insert, update, delete or clear rows, or read a private sheet      | The library with a Google auth client |
| Create a new tab with its columns                                  | The library with a Google auth client |
| Create a new spreadsheet in the user's own Drive                   | The library, signed in as the user    |

The CLI's read commands only reach public sheets, and nothing in the CLI
writes to a sheet. When the task needs writes, a private sheet or a new
spreadsheet, skip to [Write code with the library](#write-code-with-the-library).

## Query a public sheet from the shell

Every command has the same shape:

```bash
npx -y holysheets@latest read <operation> --spreadsheet-id <ID> --sheet <tab> [filters] [output]
```

- **ID** is the part of the sheet's URL between `/d/` and the next `/`.
- **tab** is the tab's name as it appears at the bottom of the sheet, in the same
  case. The `gid=` number in a URL is not accepted, and no command lists the
  tabs, so ask the user for the name when they did not give it.

Keep `@latest` in the command. Without it `npx` may reuse an older copy from
its cache, and older versions behave differently from what is described here:
through 2.5.2, for one, a misspelled filter column is ignored and every row
comes back. The first run downloads the package and takes a while; later runs are fast.

The examples below use the project's public demo sheet, which is safe to try
commands against: ID `1E0NPuF242etl5WaEa1A5W90I2NjY5WSBE_0eSkHrZbY`, tabs
`pokemon` and `moves`.

### Look before you filter

A filter only works when the column name and the value match what is in the
sheet, and neither can be guessed. Spend two cheap calls finding out:

```bash
# 1. Column names, exactly as written
npx -y holysheets@latest read describe --spreadsheet-id <ID> --sheet pokemon
# {"source":"google-sheets", ..., "columns":[{"index":0,"name":"id"},{"index":1,"name":"name"}, ...]}

# 2. One sample row, to see how the values are written
npx -y holysheets@latest read find-first --spreadsheet-id <ID> --sheet pokemon
```

In the demo sheet the sample row shows `"generation": "Generation-i"`, so
filtering on `generation equals 1` returns nothing. It is the sample row that
tells you that.

One row shows the format but not every value a column takes. When a filter
depends on that, list the distinct values:

```bash
npx -y holysheets@latest read find-many --spreadsheet-id <ID> --sheet pokemon \
  --select generation --format ndjson | sort | uniq -c
```

### Filter and choose columns

Each `--where-field` starts a filter and takes one `--where-op` and one
`--where-value`. Several filters are combined with AND.

```bash
npx -y holysheets@latest read find-many --spreadsheet-id <ID> --sheet pokemon \
  --where-field types --where-op contains --where-value dragon \
  --where-field attack --where-op gte --where-value 150 \
  --select name --select attack
# [{"name":"rayquaza","attack":"150"},{"name":"zekrom","attack":"150"}]
```

| Operator                             | Matches                                                      |
| ------------------------------------ | ------------------------------------------------------------ |
| `equals`, `not`                      | The whole value. Case-sensitive.                             |
| `contains`, `startsWith`, `endsWith` | Part of the value. Case-sensitive.                           |
| `search`                             | A regular expression anywhere in the value. Ignores case.    |
| `in`, `notIn`                        | Any or none of a list: repeat `--where-value` once per item. |
| `lt`, `lte`, `gt`, `gte`             | Numeric comparison. The value must be a number.              |

- When the user's wording may differ in case from the sheet ("Pikachu" against
  `pikachu`), use `search`, which ignores case. `equals` and `contains` would
  return nothing. Anchor the pattern for a whole-value match: `'^pikachu$'`.
- Prefer `equals` to `contains` or `startsWith` when you mean the whole value.
  `contains Generation-i` also matches `Generation-ii`, `-iii`, `-iv` and `-ix`:
  613 rows instead of 151.
- An empty cell never satisfies `lt`, `lte`, `gt` or `gte`, so rows with no
  value in that column are left out.
- There is no OR between filters. For alternatives on one column use `in`, or
  `search` with a pattern such as `'^(cave|sea)$'`. For alternatives across
  columns, run one query per alternative and merge the results.
- `--select` (repeatable) keeps only those columns and `--omit` drops columns.
  They cannot be combined.

### Operations

| Operation     | Returns                                  | No match | Several matches |
| ------------- | ---------------------------------------- | -------- | --------------- |
| `find-many`   | Array of records                         | `[]`     | All of them     |
| `find-first`  | One record                               | `null`   | The first       |
| `find-last`   | One record                               | `null`   | The last        |
| `find-unique` | One record                               | `null`   | Error, exit 1   |
| `describe`    | Column names. Takes no filters or select | n/a      | n/a             |

Add `-or-throw` to any find operation (`find-first-or-throw`) to get exit code 1
and `Record not found.` instead of an empty result. That is useful in scripts.

### Keep the output small

There is no limit, offset or sort flag, and `find-many` without filters returns
the whole tab. The demo `pokemon` tab is 1,025 rows and 1.2 MB of JSON, more
than is useful to read.

- Always pass `--select` with the columns the question needs.
- Count without reading the rows: select any one column and count lines,
  `... --select name --format ndjson | wc -l`, or pipe JSON to `jq length`.
- Sort, rank or take a top N by piping to `jq` or a short script. Values arrive
  as strings, so convert before comparing: `jq 'sort_by(.speed | tonumber)'`.
- For an export, write straight to a file instead of the terminal:
  `--format csv --output out/dragons.csv` (the directory is created). An empty
  cell becomes an empty field, and the file has no newline after the last row,
  so `wc -l` reports one line fewer than it holds.

`--format` is `json` (default), `ndjson` (one record per line, good for pipes)
or `csv`. `--pretty` indents JSON.

### Values and types

Every value comes back as a string (`"attack": "150"`, `"is_legendary": "FALSE"`)
and an empty cell is `null`. Filters still compare correctly: `gte 150` is
numeric and `--where-value true` matches a checkbox column.

To get real numbers and booleans in the output, declare the columns you care
about:

```bash
npx -y holysheets@latest read find-first --spreadsheet-id <ID> --sheet pokemon \
  --where-field name --where-op equals --where-value pikachu \
  --select id --select name --select is_legendary \
  --schema-field id --schema-type number \
  --schema-field name --schema-type string \
  --schema-field is_legendary --schema-type boolean
# {"id":25,"name":"pikachu","is_legendary":false}
```

### When a command fails

Errors go to stderr with exit code 1.

| Message                                                   | Meaning and fix                                                                                             |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `The sheet named "x" was not found.`                      | Wrong tab name. Check spelling and case, or ask the user.                                                   |
| `Failed to validate sheet name: 404 Not Found`            | Wrong ID, or the sheet is not shared publicly. Ask the user to share it as "Anyone with the link can view". |
| `The where key "x" is invalid.`                           | `--where-field` names a column the tab does not have. Names are case-sensitive: copy them from `describe`.  |
| `Filter operator "gte" requires a numeric ...`            | A text value was given to `lt`, `lte`, `gt` or `gte`.                                                       |
| `Multiple records found for unique query.`                | `find-unique` matched more than one row. Narrow the filter or use `find-first`.                             |
| `Record not found.`                                       | An `-or-throw` operation matched nothing.                                                                   |
| `Options "--select" and "--omit" cannot be used together` | Use one of them.                                                                                            |

One mistake does not fail, so check for it yourself: a misspelled `--select`
column yields records without that key, down to `{}`.

More flags (schema files, column aliases, config files for repeated use, a
header on a row other than the first) are in [references/cli.md](references/cli.md).

## Write code with the library

Read [references/library.md](references/library.md) before writing code. It has
the full method list, the authentication setup and the TypeScript typing. The
points below are the ones that most often go wrong.

```bash
npm install holysheets@latest googleapis@137.1.0
```

```js
import HolySheets from 'holysheets'

// Public sheet, read-only, no credentials
const pokemon = HolySheets.public({ spreadsheetId }).base('pokemon')

const dragons = await pokemon.findMany({
  where: { types: { contains: 'dragon' }, attack: { gte: 150 } },
  select: ['name', 'attack']
})
// [{ name: 'rayquaza', attack: '150' }, { name: 'zekrom', attack: '150' }]
```

- **Results are the records themselves.** `findMany` resolves to an array and
  `findFirst` to one record or `undefined`. Parts of the published docs show
  `result.data` and an `includeMetadata` option; neither exists in the code.
- **One instance per tab.** `.base('Users')` sets the tab on the instance and
  returns that same instance, so calling `.base()` twice on one object leaves
  both variables pointing at the second tab. Create a new
  `HolySheets.public(...)` or `new HolySheets(...)` for each tab.
- **In TypeScript, give the row type to `.base<Row>('tab')`.** Columns in
  `where`, `select` and `data` are then checked and results come back typed.
  This needs a version after 2.5.2. If `findMany` is reported as missing
  (TS2339), the project has an older version: upgrade it instead of casting.
- **Values are strings** unless you call `.defineSchema([...])`.
- **A table must exist before rows go in.** `insert` fails on a tab that has
  no header row. To start a new table, call
  `createSheet('Users', { headers: ['id', 'name'] })` (2.6.0 or later)
  and then `.base('Users')`.
- **There may be no spreadsheet yet.** `HolySheets.createSpreadsheet` (2.7.0
  or later) creates the file together with its tabs and header rows. It needs
  the user signed in to Google, which is their step to take, not yours: see
  [Start from nothing](#start-from-nothing) below.
- **Writes need authentication** and are immediate: there is no transaction and
  no undo. Prefer the `Unique` variants (`updateUniqueOrThrow`,
  `deleteUniqueOrThrow`) when the intent is to change one row. They refuse to
  act when the filter matches several rows.

### Start from nothing

When the user wants a new spreadsheet, the code signs in as them and creates it
in their own Drive. Two things have to come from the user first, and neither is
yours to do for them:

- **An OAuth client of their own**, of type "Desktop app", from a Google Cloud
  project. holysheets does not ship one yet, so without it `login` always stops
  with `There is no Google OAuth client to sign in with.` Say this up front: it
  is the slow part. The steps to relay are under
  [Sign in as the user](references/library.md#sign-in-as-the-user).
- **A sign-in in their browser**, with that client.

```bash
npx -y holysheets@latest login --client-file <path to the client's JSON file>
```

The command opens Google's consent page and waits, for up to five minutes,
until they allow the access. Ask the user to run it in their own terminal, or
run it yourself with a timeout that long and tell them a browser tab is waiting
for them. With nobody there to click, do not start it. It saves the sign-in on
the machine; never read, print or copy that file.

```js
import HolySheets from 'holysheets'

const auth = HolySheets.userAuth() // throws 01NOT_LOGGED_IN before a login

const { spreadsheetId, url } = await HolySheets.createSpreadsheet({
  auth,
  title: 'Tasks',
  sheets: [{ name: 'Tasks', headers: ['id', 'title', 'status'] }]
})

const tasks = new HolySheets({ spreadsheetId, auth }).base('Tasks')
await tasks.insert({
  data: [{ id: '1', title: 'Write the docs', status: 'todo' }]
})
```

- **Every call creates another file**, even with the same title, and a
  spreadsheet cannot be looked up by its title afterwards. A script that may
  run twice has to save the `spreadsheetId` as soon as it has one and reuse it:
  copy the pattern under
  [Create a spreadsheet](references/library.md#create-a-spreadsheet). Give the
  user the `url`.
- **The sign-in can stop working after seven days.** Google ends the sign-ins
  of a Cloud project that is still in "Testing", which is what a client the
  user has just made is. Running `login` again is the fix, so the user should
  keep the client's JSON file.
- **This sign-in reaches only the spreadsheets it created.** Opening any other
  spreadsheet with it fails, the user's own included. For those, use a public
  reader, a service account, or `login --scope spreadsheets`.
- **All of this needs 2.7.0 or later.** On an older version
  `HolySheets.createSpreadsheet` and `HolySheets.userAuth` are not functions,
  and `npx holysheets login` prints nothing at all.
