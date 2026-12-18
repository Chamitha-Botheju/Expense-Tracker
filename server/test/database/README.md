# Disposable PostgreSQL for backend tests

The integration-test database is a local PostgreSQL 17 container named
`spendwise_test`. `compose.test.yaml` binds its port only to loopback and keeps
its data directory in container tmpfs, so stopping and removing the container
discards the database. It has no bind mount or named volume.

Start the service for an explicitly requested local test-database setup:

1. Set `SPENDWISE_TEST_DB_PASSWORD` to a new local test-only password. Do not
   reuse an application or Neon credential.
2. Start the service with
   `docker compose -f server/compose.test.yaml up -d --wait`.
3. Set `TEST_DATABASE_URL` to the `spendwise_test` database on
   `localhost:55432`. Keep it in the shell environment; do not print it.
4. Run `npm run db:test:check` from `server`. This validates the target without
   opening a connection.
5. Generate the Better Auth schema with `npm run db:test:auth-schema` from
   `server`. The wrapper validates `TEST_DATABASE_URL`, sets a unique nonexistent
   dotenv path to prevent the regular server `.env` from loading, supplies only
   test auth settings, and invokes the Better Auth CLI version matching the
   installed library. Review the generated SQL before applying it.
6. Apply the generated schema with `npm run db:test:auth-apply`. This command
   revalidates `TEST_DATABASE_URL`, connects through the guarded test pool,
   verifies the current database name, and rejects `DROP DATABASE`, `DROP
   TABLE`, and `TRUNCATE` statements. The application
   migration runner does not create Better Auth's core tables; migration 001
   requires the quoted `"user"` table. The configured email/password auth flow
   also needs Better Auth's session, account, and verification tables.
7. Apply the application migrations with `npm run db:test:migrate` from
   `server`. That command validates `TEST_DATABASE_URL`, assigns it to
   `DATABASE_URL` only inside the migration process, suppresses loading the
   regular server `.env`, and then imports the existing migration runner.
8. Run `npm run db:test:verify` to confirm connectivity, the exact current
   database, and the expected Better Auth and SpendWise tables.

The test URL guard accepts only `localhost`, `127.0.0.1`, or `::1` and the exact
database name `spendwise_test`. It rejects a PostgreSQL URL query `host` override
because node-postgres treats that value as authoritative. Neither the verifier
nor the test URL guard prints the URL or credentials. Test setup must not use
`DROP DATABASE`, `DROP TABLE`, or `TRUNCATE`; disposable-container teardown is
the cleanup boundary.

When finished, stop and remove only this test Compose project with
`docker compose -f server/compose.test.yaml down`. The database exists only in
container tmpfs and is discarded with the container.
