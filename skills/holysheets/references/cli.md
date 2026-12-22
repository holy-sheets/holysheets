# holysheets CLI reference

The CLI reads public Google Sheets. It cannot write and cannot read private
sheets. The everyday workflow is in `SKILL.md`; this file covers the rest.

## Contents

- [Command forms](#command-forms)
- [All flags](#all-flags)
- [Schema: types and renamed columns](#schema-types-and-renamed-columns)
- [Config file](#config-file)
- [Header on another row](#header-on-another-row)
- [Output formats](#output-formats)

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
