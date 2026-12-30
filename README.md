# TabTidy

TabTidy saves web links with a name, purpose, and collection. The Flask backend
serves both the dashboard and the API; the Chrome extension is kept separately
in `chrome-extension/`.

## Project layout

- `app.py` — Flask routes, authentication, and database models
- `templates/` and `static/` — dashboard page and assets
- `chrome-extension/` — unpacked Chrome extension
- `test_app.py` — focused API and dashboard checks
- `requirements.txt` and `Procfile` — Python dependencies and production start command

## Run locally

In PowerShell, from the project directory:

```powershell
.\.venv\Scripts\Activate.ps1
$env:SECRET_KEY = "use-a-long-random-value-and-keep-it-the-same"
$env:DATABASE_URL = "sqlite:///tabtidy.db"
python -m flask --app .\app.py run --host 127.0.0.1 --port 5000
```

Keep the terminal open and browse to <http://127.0.0.1:5000/>. The database is
local to this computer. The `/healthz` route checks that the backend and its
database are reachable.

The extension can be loaded from `chrome-extension/` at `chrome://extensions`
with Developer mode enabled. Select **Local computer** in its popup while the
local Flask server is running.

Run the checks with:

```powershell
python test_app.py
```

## Accounts and email

Registration accepts normal email addresses from any provider, including
plus-addresses. Email matching is case-insensitive. Each account sees only its
own links. If an address is already registered, log in rather than creating a
second account. This version does not send verification or password-reset
emails.

## Make the app public

`127.0.0.1` is reachable only from the computer running Flask. To let people
use TabTidy from other browsers, deploy the repository as a public HTTPS web
service and connect it to a persistent PostgreSQL database:

1. Push this project to a Git repository and connect that repository to Render.
   `render.yaml` defines the web service, generated `SECRET_KEY`, and health
   check. It does not create a database or select a database plan.
2. Create a persistent Render PostgreSQL database and set the web service's
   `DATABASE_URL` to its internal connection string. Do not use SQLite on an
   ephemeral web service; its local file is not shared between instances and
   may be erased.
3. Deploy and open the service's HTTPS URL. Users can register there; their
   links are stored in the shared database but remain scoped to their own
   account.
4. In the extension popup, select **Hosted server**. If the deployed hostname
   differs from the existing hosted URL, update the hosted option in
   `chrome-extension/popup.html`, add that origin to `host_permissions` in
   `chrome-extension/manifest.json`, and reload the extension.

Local SQLite accounts and links are not automatically copied to PostgreSQL.
Deploying the code does not publish it by itself; the repository must be
connected to the hosting provider and deployed.
