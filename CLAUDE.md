# Drawer

## Deploying

- Pushing `main` deploys: Cloud Build trigger `drawer-us-west1` in GCP project `drawer-459014`.
  The `drawer-service-us-west2` trigger (project `dink-380818`) always fails with
  "cloudbuild.yaml not found"; ignore it.
- Deploys do **not** run database migrations. Run them by hand (below).

## Apps

The server hosts several apps (the Daily Doodle, Late Edition, Wishlist) on one backend and database.
Each lives in `server/internal/apps/<name>` and brings its own API routes, tickers and cron
jobs; `server/internal/routes/routes.go` is the shared core (sign-in, users, friends, push,
admin basics). The `APP` env var picks the apps a server runs: `all` (default), or names like
`crossword`, so one build can run as one app's service. A new app is a new package there,
added to the list in `server/cmd/drawer/main.go`.

## Production migrations

Migrations live in `server/migrations` and run with `geni`, from the `server/` directory
(geni reads `./migrations`). Turso needs an auth token in `DATABASE_TOKEN`; the URL alone
gets "empty JWT token".

Check what's pending first:

```bash
cd server && DATABASE_URL="libsql://drawer-db-proctorinc.aws-us-west-2.turso.io" geni status
```

Then apply:

```bash
cd server && DATABASE_URL="libsql://drawer-db-proctorinc.aws-us-west-2.turso.io" geni up
```

`geni up` applies every pending file in `server/migrations`, including uncommitted ones in
the working tree, so check `geni status` against what you mean to ship.

`geni up` (and `geni dump`) rewrite `server/migrations/schema.sql` from the database. Keep that
dump, but delete its `CREATE TABLE sqlite_sequence(name,seq);` line: the dev database and the Go
tests execute `schema.sql`, and SQLite refuses to create `sqlite_sequence`.
