# Day 6 — Coworking room scheduler with Docker Compose

A small room-booking API backed by PostgreSQL. Compose starts the database, waits for it to accept TCP connections **and** for the booking table to exist, then starts the API. Both containers have health checks, and the database stores its data in a named volume.

## Start

Requirements: Docker Desktop (or a running Docker Engine) and Docker Compose. From this project directory in Terminal:

```bash
cp -n .env.example .env
docker compose up -d --build --wait
docker compose ps
curl -s http://127.0.0.1:38615/health
```

`.env` is ignored by Git. Its sample password and credentials are **for local demonstration only**; replace them for any real deployment. `APP_PORT` sets the host port and defaults to 38615; the API is bound to localhost. The database is reachable only inside the Compose network. If the port is in use, set a free `APP_PORT` in `.env` and use that port in the curl examples. For the Node verification script, set `APP_BASE_URL` to the matching URL.

## Book a room

```bash
curl -i -X POST http://127.0.0.1:38615/bookings \
  -H 'Content-Type: application/json' \
  -d '{"room":"cedar","bookedBy":"Asha","startsAt":"2027-01-15T10:00:00Z","endsAt":"2027-01-15T11:00:00Z"}'
```

Valid input returns `201` and the saved booking. Times must be valid UTC timestamps ending in `Z`, and `endsAt` must be later than `startsAt`. `GET /bookings` lists the first 100 bookings ordered by start time; `GET /bookings/:id` retrieves one. An overlapping reservation in the same room returns `409`; back-to-back bookings such as 10:00–11:00 and 11:00–12:00 are accepted. The same time in a different room is also allowed.

## Verify startup, overlap prevention and persistence

The verification script uses Node.js 22+ on the host, creates test bookings using unique room IDs, checks actual HTTP responses, and prints a `PERSISTENCE_ID`. It does not remove those bookings.

```bash
npm test
npm run verify:api
```

Copy the printed ID. Stop and remove only this Compose project's containers and network, retaining the named volume; then bring the stack back and check that exact booking:

```bash
docker compose down
docker compose up -d --wait
npm run verify:api -- --check-persistence <booking-id>
```

Replace `<booking-id>` with the number printed by the first command. `docker compose down` preserves the volume. `docker compose down -v` **deletes the database volume and its bookings**; use it only if you explicitly want to remove them. The captured run is in [evidence/compose-verification.txt](evidence/compose-verification.txt).

## Design and trade-offs

```text
client → localhost:38615 → app /health + /bookings
                              │ waits for db health at startup
                              ▼
                     PostgreSQL :5432 (private network)
                              │
                        booking_data volume
```

The database's GiST exclusion constraint rejects intersecting `[start, end)` ranges for the same room, including concurrent writes. The DB, not an application-side check followed by an insert, is the source of truth. This costs extra index storage and write work, and highly contended booking workloads may need transaction retry/locking strategies; it avoids silently double-booking when requests race.

`depends_on: service_healthy` gates **initial startup**, not ongoing recovery. The API's `/health` performs a database query and returns `503` when unavailable; requests also return `503` on DB failures. Connections are acquired per operation from a pool, allowing later requests to reconnect after PostgreSQL returns. The initial SQL runs only when PostgreSQL initializes an empty volume: changing credentials or schema files later does not migrate existing data. A production deployment needs migrations, secrets management, authentication and authorization, backups, pagination, and a considered retry policy. Do not expose the sample API or credentials to untrusted users.

For the Compose dependency and health behavior see [Docker's startup-order documentation](https://docs.docker.com/compose/how-tos/startup-order/); for the overlap constraint see [PostgreSQL range types](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT).
