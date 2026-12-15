# Hostel Complaint Portal

## Login setup

Run `Database/schema.sql` in MySQL Workbench for either a fresh or existing
database. It creates missing tables, adds the password-hash column if needed,
and seeds the sample user accounts without adding sample complaints.
`Database/auth_migration.sql` is available as a standalone, rerunnable migration
for an existing database.

From the `Backend` directory, create your local environment file and set your
MySQL password in it:

```powershell
Copy-Item .env.example .env
notepad .env
npm install
```

`.env` is ignored by Git. Never commit it or put real credentials in source
files. If your MySQL setup uses different connection details, update the
corresponding values in `.env`.
Set `PORT` to `5000` for local development. Set `DB_SSL=true` if your MySQL
provider requires TLS; if it supplies a custom CA, set `DB_SSL_CA` to that
certificate.

Set a password for each existing account from the `Backend` directory. The
password prompt is hidden while typing:

```powershell
npm run set-password -- student1@example.invalid
npm run set-password -- student2@example.invalid
npm run set-password -- warden@example.invalid
npm run set-password -- technician1@example.invalid
npm run set-password -- technician2@example.invalid
```

Then start the app from the `Backend` directory with `npm start`. Open
`http://localhost:5000` on the computer, or use the mobile steps below. Sign in
with the account email and password set above. Accounts and password resets are
managed by the administrator; public registration is not enabled.

## Run on a phone (same Wi-Fi)

1. Keep MySQL running and start the app as described above.
2. Connect the phone and computer to the same trusted Wi-Fi network. Guest Wi-Fi
   may block devices from reaching each other.
3. On Windows, run `ipconfig` and note the computer's IPv4 address under its
   active Wi-Fi adapter (for example, `192.168.1.25`).
4. On the phone, open `http://<computer-ipv4>:5000`, replacing the placeholder
   with that address (for example, `http://192.168.1.25:5000`).
5. If Windows Firewall prompts, allow Node.js on private networks. If it does
   not, allow inbound TCP port 5000 for private networks.

Keep the backend running while using the app. This HTTP setup is for testing on
a trusted local network only; do not port-forward the app or use it for public
internet access without deploying it behind HTTPS.

## Deploy to Render

The app uses MySQL. Render's managed database is PostgreSQL, so use a separate
MySQL provider that allows connections from Render; `localhost` will not reach
your computer's database from a Render service.

1. Create a MySQL database with your chosen provider. Allow the Render service
   to connect, and note the host, database name, username, and password.
2. Run `Database/schema.sql` against that database. If the provider doesn't
   allow `CREATE DATABASE` or `USE`, select the database in its console and run
   the remaining schema statements there.
3. In Render, create a Blueprint from this repository and use the included
   `render.yaml`, or create a Web Service with the repository root as its root
   directory. The blueprint installs dependencies from `Backend` and starts
   the Express app.
4. Set `DB_HOST`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` in the Render service's
   environment. Set `DB_SSL=true` if required by the database provider, and
   `DB_SSL_CA` if it requires a custom CA certificate. Keep these values in
   Render's environment settings, not in Git.
5. Deploy and open the HTTPS URL Render gives the service. Render supplies
   `PORT` automatically; the app serves both the frontend and API on that port.

The included [render.yaml](./render.yaml) leaves database values unsynced so
you can enter them privately in Render. For local setup, use the `.env` file
described above instead.
