# Creating Spreadsheets

`HolySheets.createSpreadsheet` creates a spreadsheet file in Google Drive, with its sheets (tabs) and their header rows, so it can be used as a database right away.

It is called on `HolySheets` itself, not on an instance: there is no spreadsheet to point at yet.

## createSpreadsheet

### Example

```typescript
import HolySheets from 'holysheets'

// The sign-in saved by `npx holysheets login`. Any other auth client works too.
const auth = HolySheets.userAuth()

const created = await HolySheets.createSpreadsheet({
  auth,
  title: 'Shop',
  sheets: [
    { name: 'Users', headers: ['id', 'name', 'email'] },
    { name: 'Orders', headers: ['id', 'total'] }
  ]
})

console.log(created)
// {
//   spreadsheetId: '1AbC...xyz',
//   url: 'https://docs.google.com/spreadsheets/d/1AbC...xyz/edit',
//   title: 'Shop',
//   sheets: [
//     { sheetId: 0, title: 'Users', index: 0, rowCount: 1000, columnCount: 26, headers: ['id', 'name', 'email'] },
//     { sheetId: 1837462951, title: 'Orders', index: 1, rowCount: 1000, columnCount: 26, headers: ['id', 'total'] }
//   ]
// }
```

Keep the `spreadsheetId`: it is what every later run needs to open the same spreadsheet.

```typescript
interface User {
  id: string
  name: string
  email: string
}

const users = new HolySheets({
  spreadsheetId: created.spreadsheetId,
  auth
}).base<User>('Users')

await users.insert({
  data: [{ id: '1', name: 'Alice', email: 'alice@example.com' }]
})
```

### Options

| Option     | Type     | Required | Description                                                                                                                                     |
| ---------- | -------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth`     | client   | yes      | Who creates the spreadsheet. The file is created in this account's Drive and belongs to it.                                                     |
| `title`    | `string` | yes      | Name of the spreadsheet file.                                                                                                                   |
| `sheets`   | array    | no       | The sheets to create, in order. Without them, Google creates one empty sheet and names it in the account's language (`Sheet1`, `Página1`, ...). |
| `locale`   | `string` | no       | Locale of the spreadsheet, such as `en_US` or `pt_BR`.                                                                                          |
| `timeZone` | `string` | no       | Time zone of the spreadsheet, such as `America/Sao_Paulo`.                                                                                      |

Each item of `sheets`:

| Option        | Type       | Default | Description                                                                                                              |
| ------------- | ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------ |
| `name`        | `string`   |         | Name of the sheet. Required.                                                                                             |
| `headers`     | `string[]` | none    | Column names, written to the first row. Without them the sheet is created empty.                                         |
| `rowCount`    | `number`   | `1000`  | Number of rows in the grid.                                                                                              |
| `columnCount` | `number`   | `26`    | Number of columns in the grid. Raised to the number of headers when there are more of them, whether or not it was given. |

### Returns

The `spreadsheetId`, the `url` of the spreadsheet in Google Sheets, its `title`, and the `sheets` that were created, each described as [`createSheet`](./creating-sheets.md#returns) describes a sheet.

## Whose spreadsheet it is

The file is created in the Drive of the account that `auth` belongs to.

- **Signed in as a person** (`HolySheets.userAuth()` after [`holysheets login`](../cli/login.md), or your own OAuth2 client): the spreadsheet shows up in that person's Drive, like one they created by hand.
- **Service account**: the spreadsheet belongs to the service account. It does not show up in your own Drive, and HolySheets! does not share files. To get a spreadsheet in a person's Drive, sign in as that person.

The `drive.file` scope is enough to create a spreadsheet and to work with it afterwards.

## Behavior

- **One request.** The file, its sheets and their header rows are created together.
- **Headers are text.** A header such as `2024` or `=total` is stored as written, not as a number or a formula. Leading and trailing spaces are removed.
- **Sheet names are unique without regard to case**, as in Google Sheets itself: `Users` and `users` cannot be in the same spreadsheet.
- **Every call creates a new file.** Two spreadsheets can have the same title, so calling it twice makes two. A setup script that may run more than once should store the `spreadsheetId` the first time and reuse it.

## Errors

| Error                     | `error.code`             | When                                               |
| ------------------------- | ------------------------ | -------------------------------------------------- |
| `SheetAlreadyExistsError` | `01SHEET_ALREADY_EXISTS` | Two sheets have the same name. Nothing is created. |
| `InvalidHeaderError`      | `02INVALID_HEADER`       | A header is empty. Nothing is created.             |
| `DuplicatedHeaderError`   | `02DUPLICATE_HEADER`     | A sheet repeats a header. Nothing is created.      |
| `NotLoggedInError`        | `01NOT_LOGGED_IN`        | `HolySheets.userAuth()` found no saved sign-in.    |

## What it does not do

It does not share the spreadsheet, move it to a folder, or make it public. Those are done in Google Drive. To add a sheet to a spreadsheet that already exists, use [`createSheet`](./creating-sheets.md).
