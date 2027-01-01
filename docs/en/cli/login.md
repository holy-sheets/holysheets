# Login

`holysheets login` signs you in to Google from the terminal and saves the sign-in on your machine. Scripts that use the library can then create and edit spreadsheets as you, with no service account and no key file.

```bash
npx holysheets login --client-file ./client_secret.json
```

Your browser opens on Google's consent page. Once you allow the access, the terminal reports where the sign-in was saved:

```text
Signed in. The sign-in was saved to /home/you/.config/holysheets/credentials.json
```

The read commands are not affected: they keep working on public spreadsheets, with no sign-in.

## The OAuth client

Google signs people in on behalf of an _OAuth client_, which identifies the application that is asking. HolySheets! does not ship with one yet, so for now `login` needs yours:

1. In the [Google Cloud console](https://console.cloud.google.com/), choose or create a project and enable the **Google Sheets API**.
2. Set up the OAuth consent screen. While its publishing status is _Testing_, add your own Google account as a test user.
3. Create an OAuth client of type **Desktop app** and download its JSON file.

Pass the file with `--client-file`, or give the client in the environment:

```bash
export HOLYSHEETS_OAUTH_CLIENT_ID="...apps.googleusercontent.com"
export HOLYSHEETS_OAUTH_CLIENT_SECRET="..."
npx holysheets login
```

A client of type _Web application_ is refused: Google sends its answers only to the addresses registered for it, and the port `login` listens on changes at every run.

::: tip Sign-ins of a project in testing expire
Google ends the sign-ins of a project whose publishing status is _Testing_ seven days after consent. Run `holysheets login` again when that happens, or publish the app.
:::

## What it can access

By default `login` asks for the `drive.file` scope only: the spreadsheets created with this sign-in, and nothing else in your Drive. That is enough for [`createSpreadsheet`](../guides/creating-spreadsheets.md) and for everything done afterwards in the spreadsheets it creates.

To work with spreadsheets that already exist, ask for the `spreadsheets` scope instead:

```bash
npx holysheets login --client-file ./client_secret.json --scope spreadsheets
```

## Using the sign-in in code

```typescript
import HolySheets from 'holysheets'

const auth = HolySheets.userAuth()

const { spreadsheetId } = await HolySheets.createSpreadsheet({
  auth,
  title: 'Tasks',
  sheets: [{ name: 'Tasks', headers: ['id', 'title', 'done'] }]
})

const tasks = new HolySheets({ spreadsheetId, auth }).base('Tasks')
await tasks.insert({ data: [{ id: '1', title: 'Write docs', done: 'FALSE' }] })
```

`HolySheets.userAuth()` throws `NotLoggedInError` (`error.code === '01NOT_LOGGED_IN'`) when there is no saved sign-in.

## Options

| Flag                   | Default       | Description                                                                                                |
| ---------------------- | ------------- | ---------------------------------------------------------------------------------------------------------- |
| `--client-file <path>` |               | JSON file of an OAuth client of type "Desktop app".                                                        |
| `--scope <scope>`      | `drive.file`  | Access to ask for. Repeatable. `spreadsheets` is short for `https://www.googleapis.com/auth/spreadsheets`. |
| `--port <number>`      | any free port | Local port that receives the answer from Google.                                                           |
| `--timeout <seconds>`  | `300`         | How long to wait for you to finish in the browser.                                                         |
| `--no-browser`         |               | Print the sign-in address instead of opening a browser.                                                    |

| Environment variable             | Description                                          |
| -------------------------------- | ---------------------------------------------------- |
| `HOLYSHEETS_OAUTH_CLIENT_ID`     | OAuth client to sign in with, when no file is given. |
| `HOLYSHEETS_OAUTH_CLIENT_SECRET` | Its secret.                                          |
| `HOLYSHEETS_CREDENTIALS_FILE`    | Where the sign-in is saved, instead of the default.  |

## How it works

`login` uses Google's sign-in flow for desktop applications. It listens on a random port of `127.0.0.1`, sends you to Google with a one-time code challenge (PKCE), and receives the answer on that port. The port is closed as soon as the answer arrives or the timeout passes.

The browser has to run on the same machine as the command, because that is where Google sends the answer. On a remote machine, choose the port with `--port`, forward it (`ssh -L 8085:127.0.0.1:8085 ...`) and open the printed address locally.

## Where the sign-in is saved

| System       | File                                                                  |
| ------------ | --------------------------------------------------------------------- |
| Linux, macOS | `~/.config/holysheets/credentials.json` (or under `$XDG_CONFIG_HOME`) |
| Windows      | `%APPDATA%\holysheets\credentials.json`                               |

`login` checks that it can write there before it opens the browser, and if saving fails after you have allowed the access, it revokes that access again.

The file can be read by your user only. It holds a refresh token, which gives the access you allowed until it is revoked: treat it like a password and keep it out of repositories. It is in Google's "authorized user" format, so other Google libraries can read it too.

## Logout

```bash
npx holysheets logout
```

Revokes the access at Google and removes the saved file. A file that does not hold a sign-in saved by `holysheets` is left in place, so pointing `HOLYSHEETS_CREDENTIALS_FILE` at something else by mistake does not delete it.
