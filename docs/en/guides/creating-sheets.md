# Creating Sheets

`createSheet` adds a sheet (tab) to an existing spreadsheet. Given a list of headers, it also writes the header row, so the new sheet can be used as a table right away.

It needs an authenticated instance with write access to the spreadsheet. The public reader does not have this method.

## createSheet

### Example

```typescript
const db = new HolySheets({ spreadsheetId, auth })

const created = await db.createSheet('Users', {
  headers: ['id', 'name', 'email']
})

console.log(created)
// {
//   sheetId: 1837462951,
//   title: 'Users',
//   index: 1,
//   rowCount: 1000,
//   columnCount: 26,
//   headers: ['id', 'name', 'email']
// }
```

The instance keeps pointing at the sheet it was on. Call `base()` to work with the new one:

```typescript
interface User {
  id: string
  name: string
  email: string
}

const users = db.base<User>('Users')

await users.insert({
  data: [{ id: '1', name: 'Alice', email: 'alice@example.com' }]
})

const alice = await users.findFirst({ where: { id: '1' } })
```

### Options

| Option        | Type       | Default            | Description                                                                                 |
| ------------- | ---------- | ------------------ | ------------------------------------------------------------------------------------------- |
| `headers`     | `string[]` | none               | Column names, written to the first row. Without them the sheet is created empty.            |
| `index`       | `number`   | after the last one | 0-based position of the sheet among the others.                                             |
| `rowCount`    | `number`   | `1000`             | Number of rows in the grid.                                                                 |
| `columnCount` | `number`   | `26`               | Number of columns in the grid. Raised to the number of headers when there are more of them. |

### Returns

The new sheet's `sheetId` (the `gid` in its URL), `title`, `index`, `rowCount`, `columnCount`, and the `headers` as they were written.

## Behavior

- **One request.** The sheet and its header row are created together. If the request fails, the spreadsheet is left as it was: there is never a sheet without its headers.
- **Headers are text.** A header such as `2024` or `=total` is stored as written, not as a number or a formula. Leading and trailing spaces are removed.
- **Names are unique without regard to case**, as in Google Sheets itself: with a sheet named `Users`, creating `users` is rejected.

## Errors

| Error                     | `error.code`             | When                                                                 |
| ------------------------- | ------------------------ | -------------------------------------------------------------------- |
| `SheetAlreadyExistsError` | `01SHEET_ALREADY_EXISTS` | The spreadsheet already has a sheet with that name. Nothing changes. |
| `InvalidHeaderError`      | `02INVALID_HEADER`       | A header is empty. Nothing is sent to Google.                        |
| `DuplicatedHeaderError`   | `02DUPLICATE_HEADER`     | A header is repeated. Nothing is sent to Google.                     |

A setup script that may run more than once can treat an existing sheet as done:

```typescript
try {
  await db.createSheet('Users', { headers: ['id', 'name', 'email'] })
} catch (error) {
  if ((error as { code?: string }).code !== '01SHEET_ALREADY_EXISTS') {
    throw error
  }
}
```

## What it does not do

`createSheet` works inside a spreadsheet that already exists and that the credentials can edit. To create the spreadsheet file itself, use [`createSpreadsheet`](./creating-spreadsheets.md). Sharing a spreadsheet is done in Google Sheets.
