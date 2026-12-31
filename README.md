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
emails. After signing in, **Account settings** displays the account email and
lets the user change email or password after confirming the current password.

## Free public setup (Render + Neon)

`127.0.0.1` is reachable only from the computer running Flask. To let people
use TabTidy from other browsers without paying, keep the web service on
Render's Free plan and use a Neon Free PostgreSQL database. The free plans have
limits: Render spins down an idle web service, so the first visit may be slow;
Neon scales database compute to zero while idle. Check the providers' current
limits before relying on this for important data.

1. Push this project to a Git repository and connect that repository to Render.
   `render.yaml` defines the web service, generated `SECRET_KEY`, and health
   check. It does not create a database or select a database plan.
2. Create a free project in [Neon](https://neon.com/). In the Neon Console,
   click **Connect**, select the default branch/database/role, and copy the
   pooled PostgreSQL connection string.
3. In the Render web service's **Environment** settings, add `DATABASE_URL`
   and paste the Neon connection string as its value. Keep the connection
   string private; do not put it in this repository. Do not use SQLite on
   Render's ephemeral filesystem because its local file can be erased.
4. Save the environment change and deploy. Open `/healthz`; it should return
   `{"ok":true}`. Then open the service's HTTPS URL. Users can register there; their
   links are stored in the shared database but remain scoped to their own
   account.
5. In the extension popup, select **Hosted server**. If the deployed hostname
   differs from the existing hosted URL, update the hosted option in
   `chrome-extension/popup.html`, add that origin to `host_permissions` in
   `chrome-extension/manifest.json`, and reload the extension.

Local SQLite accounts and links are not automatically copied to PostgreSQL.
Create the account again after connecting Neon. The no-cost setup is suitable
for trying out TabTidy, not a guarantee of always-on production service.
