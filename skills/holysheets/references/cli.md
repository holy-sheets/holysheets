# holysheets CLI reference

The CLI reads public Google Sheets. It cannot write and cannot read private
sheets. Two more commands, `login` and `logout`, save and remove a Google
sign-in that the library uses. The everyday workflow is in `SKILL.md`; this file covers the rest.

## Contents

- [Command forms](#command-forms)
- [All flags](#all-flags)
- [Schema: types and renamed columns](#schema-types-and-renamed-columns)
- [Config file](#config-file)
- [Header on another row](#header-on-another-row)
- [Output formats](#output-formats)
- [login and logout](#login-and-logout)

## Command forms

```bash
holysheets read <operation> [flags]
holysheets google-sheets read <operation> [flags]   # same thing, source named explicitly
```

Operations: `find-many`, `find-first`, `find-last`, `find-unique`, each with an
`-or-throw` variant, and `describe`.

Run it with `npx -y holysheets@latest ...`, or as `npx holysheets ...` inside a project
that has the package installed.

## All flags

| Flag                           | Meaning                                                       | Default |
| ------------------------------ | ------------------------------------------------------------- | ------- |
| `--spreadsheet-id <id>`        | Spreadsheet ID. Required, here or in the config file.         |         |
| `--sheet <name>`               | Tab name. Required, here or in the config file.               |         |
| `--config <path>`              | JSON file with defaults                                       |         |
| `--header-row <number>`        | Row that holds the column names                               | `1`     |
| `--where-field <field>`        | Starts a filter (repeatable)                                  |         |
| `--where-op <op>`              | Operator for the current filter                               |         |
| `--where-value <value>`        | Value for the current filter. Repeat it for `in` and `notIn`. |         |
| `--select <field>`             | Keep only this column (repeatable)                            | all     |
| `--omit <field>`               | Drop this column (repeatable). Not together with `--select`.  | none    |
| `--format <json\|csv\|ndjson>` | Output format                                                 | `json`  |
| `--pretty`                     | Indent JSON output                                            | off     |
| `--output <path>`              | Write to a file instead of stdout. Creates the directory.     | stdout  |
| `--schema-file <path>`         | Schema from a JSON file                                       |         |
| `--schema-json <json>`         | Schema as an inline JSON string                               |         |
| `--schema-field <name>`        | Starts a schema entry (repeatable)                            |         |
| `--schema-type <type>`         | `string`, `number`, `boolean` or `date` for the current entry |         |
| `--schema-nullable`            | The current entry may be empty                                | off     |
| `--schema-alias <name>`        | Output the current column under another name                  |         |
| `--skip-sheet-validation`      | Skip the check that the tab exists. One request fewer.        | off     |

`describe` accepts neither `--where-*` nor `--select` nor `--omit`, and has no
CSV output.

## Schema: types and renamed columns

Without a schema every value is a string. A schema converts the listed columns
and can rename them. Give it in one of three ways, never two at once.

Flags, one group per column:

```bash
npx -y holysheets@latest read find-many --spreadsheet-id <ID> --sheet pokemon \
  --where-field hp --where-op gte --where-value 200 \
  --select name --select hp \
  --schema-field name --schema-type string --schema-alias pokemon \
  --schema-field hp --schema-type number
# [{"pokemon":"chansey","hp":250}, ...]
```

Inline JSON, where `as` is the alias:

```bash
--schema-json '[{"key":"name","type":"string","as":"pokemon"},{"key":"hp","type":"number"}]'
```

A file with the same array:

```bash
--schema-file ./schema.json
```

Add `--schema-nullable` (or `"nullable": true`) to a column that has empty
cells. An empty cell in a `number`, `boolean` or `date` column that is not
nullable is an error.

## Config file

For several commands against the same sheet, put the repeated flags in a file:

```json
{
  "defaults": {
    "spreadsheetId": "1E0NPuF242etl5WaEa1A5W90I2NjY5WSBE_0eSkHrZbY",
    "sheet": "moves",
    "headerRow": 1,
    "format": "json",
    "pretty": false,
    "skipSheetValidation": false
  }
}
```

```bash
npx -y holysheets@latest read find-many --config holysheets.config.json \
  --where-field type --where-op equals --where-value dragon \
  --where-field power --where-op gte --where-value 120 \
  --select move_name --select power
```

Flags on the command line override the file.

## Header on another row

When the column names are not on row 1, pass `--header-row`. Rows above it are
ignored and the records start on the row below it.

```bash
npx -y holysheets@latest read describe --spreadsheet-id <ID> --sheet <tab> --header-row 3
```

If `describe` returns names that look like data, or empty names, the header is
probably on another row.

## Output formats

| Format   | Shape                                    | Use it for                   |
| -------- | ---------------------------------------- | ---------------------------- |
| `json`   | An array, or one object for single finds | Reading, `jq`                |
| `ndjson` | One JSON object per line                 | Counting, `head`, streaming  |
| `csv`    | A header line and one line per record    | Spreadsheets and other tools |

A single-record operation that matches nothing prints `null`.

## login and logout

`login` signs the user in to Google through their browser and saves the
sign-in for the library (`HolySheets.userAuth()`). It does not change the read
commands, which stay public-only. What the user has to prepare, and when to ask
for it, is in [library.md](library.md#sign-in-as-the-user); this section is the
command itself.

```bash
npx -y holysheets@latest login --client-file <path> [--scope <scope>]... \
  [--port <number>] [--timeout <seconds>] [--no-browser]
npx -y holysheets@latest logout
```

| Flag                   | Default       | Meaning                                                          |
| ---------------------- | ------------- | ---------------------------------------------------------------- |
| `--client-file <path>` |               | JSON of an OAuth client of type "Desktop app" from Google Cloud. |
| `--scope <scope>`      | `drive.file`  | Access to ask for. Repeatable. Short names work: `spreadsheets`. |
| `--port <number>`      | any free port | Local port that receives Google's answer.                        |
| `--timeout <seconds>`  | `300`         | How long to wait for the person in the browser.                  |
| `--no-browser`         |               | Print the sign-in address instead of opening a browser.          |

The command prints the address and its progress on stderr, waits, and ends
with one line on stdout: `Signed in. The sign-in was saved to <path>`. On
failure it exits with code 1 and a message such as `The sign-in was cancelled
in the browser.` or `The sign-in was not finished within 300 seconds.`

- **It needs holysheets 2.7.0 or later.** An older version does not know the
  command: it prints nothing and exits with code 0, so no output at all means
  "upgrade". From 2.7.0 on, a command that does not exist is an error.
- **`--client-file` is required for now**, since the package has no OAuth
  client of its own yet. Without it the answer is
  `There is no Google OAuth client to sign in with.` The client can also come
  from `HOLYSHEETS_OAUTH_CLIENT_ID` and `HOLYSHEETS_OAUTH_CLIENT_SECRET`.
- It waits for a person, so it outlives a short command timeout. Ask the user
  to run it, or give it at least the `--timeout` it was started with. With
  nobody there to click, do not start it.
- The browser must be on the machine that runs the command.
- The sign-in is saved to `~/.config/holysheets/credentials.json`
  (`%APPDATA%\holysheets\credentials.json` on Windows), or to the path in
  `HOLYSHEETS_CREDENTIALS_FILE`. It holds a refresh token: do not read or print
  it. If the file cannot be written, `login` says so before opening the
  browser.
- `logout` revokes the access at Google and removes the file. It leaves alone
  a file that is not a sign-in saved by holysheets, and says so.
