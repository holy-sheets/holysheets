# Authentication

HolySheets! requires a Google Auth client:

- **JWT (Service Account)**: Easy for server-to-server.
- **OAuth2**: For user-based access.

Ensure credentials have access to the target sheet. Add the service account email as an editor to the spreadsheet.

## Signing in from the terminal

For scripts that run on your own machine, [`holysheets login`](../cli/login.md) signs you in through the browser and saves the sign-in. `HolySheets.userAuth()` then gives the auth client:

```typescript
import HolySheets from 'holysheets'

const auth = HolySheets.userAuth()
const db = new HolySheets({ spreadsheetId, auth })
```
