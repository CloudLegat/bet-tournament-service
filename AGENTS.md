# AGENTS.md

## Commands

Run from the repository root.

```bash
yarn install
yarn lint
yarn test
yarn test:unit src/modules/tournament/domain/tests/ledger-bet.spec.ts
yarn test:integration --runTestsByPath src/modules/tournament/tests/tournament.test.ts -t 'concurrent settle/rollback'
yarn build
yarn cli tournament:register
yarn cli producer --players 5 --bets 20 --scenario all
```

For the local stack, follow the README Quick start. Process configuration is in `ops/docker/*.env`. Integration tests need a Docker daemon for Testcontainers.
Without a local Node installation, use `cd ops/docker && docker compose run --rm app yarn <script>`.

## Architecture

- Keep the domain independent of Nest and SQL. `TournamentWindow` decides the scoring window and finalization grace boundary. `LedgerBet` decides settlement redelivery, rejected rollback outcomes, and resettlement eligibility. PostgreSQL enforces unique bet and case keys, rollback player/ID/timestamp guards, and bet-to-player locking atomically. Application code uses the domain and ports. Infrastructure owns SQL, including totals and ranking.
- Define ports in `application/ports` and inject them with `Symbol('UPPER_SNAKE')` tokens. HTTP controllers and CLI commands only validate input and dispatch through `CommandBus` or `QueryBus`; only the demo `producer` publishes directly.
- Place the RMQ consumer controller and the outbox relay in `infrastructure/messaging`. Register providers per bootstrap mode in `tournament.module.ts`.
- Errors are classes that set `this.name`, one per file; application re-exports domain errors. Return expected failures as `Result` and map them exhaustively with `instanceof` and a `never` check at the boundary.
- HTTP plumbing lives in `src/modules/common`. Payload fields are snake_case; every response field needs a Swagger description and example.
- Put test fakes in `src/libs/fake`. Migrations are one `Create*Table` per table in the showcase form; the repo is unreleased, so edit them in place.

## Invariants

- Accept monetary amounts as strings. Keep money, rates, and points out of floating-point arithmetic.
- Scope ledger, parking decisions, standings, and adjustments by `tournament_id`. Apply bet events to the configured tournament. The installation-wide outbox uses a global UUID for delivery deduplication.
- Process each event in one `READ COMMITTED` transaction. Lock the bet first, then the player. ACK after COMMIT or after a permanent failure's parking publish is confirmed.
- Use the bet ledger for settlement idempotency. Preserve each rollback’s AMQP message ID when present. A tombstone blocks a late settlement. A player mismatch parks as `player_mismatch` even on a tombstone.
- Rollback removes the stored award from the player total. Park a distinct older rollback against a reinstated settlement as `payload_conflict`. Resettlement preserves rollback IDs and `last_rollback_at`. Parking and redrive preserve the original AMQP identity and timestamps.
- `reached_at` is the maximum `settled_at` among active settlements with positive points.
- Run migrations as the database owner. Use `tournament:register` to create a tournament or add approved currencies to an active tournament. Web, consumer, and other CLI commands verify that name, window, grace, and rates match the stored configuration.
- Write prize events to `main.outbox_events` within the business transaction. Lock the outbox before assigning its sequence so sequence order follows commit order. Only the consumer relay publishes prize events.
- Use `parking:show` before `parking:resettle`. Compare the parked revision under the bet lock and commit the audited correction before ACK.

## Known pitfalls

- Use one atomic rollback UPSERT. Separate UPDATE and tombstone INSERT statements can lose a rollback that races a settlement.
- Recompute `reached_at` in a new statement after locking the player row so it sees a fresh snapshot.
- TypeORM returns `[rows, count]` for a bare `UPDATE ... RETURNING`; wrap it in a CTE and `SELECT` when you need the rows.
- Keep queue arguments in code and `ops/docker/rabbitmq/definitions.json` identical to avoid `406 PRECONDITION_FAILED`. At-least-once dead-lettering requires `reject-publish` from the broker policy.
- Before recreating the main queue for an argument change, stop the producer and consumer and verify the queue is empty. Preserve parking.
- Keep runtime imports for classes Nest injects by type. Preserve the TypeORM connection name in resolved options because pool shutdown uses it.
- Run parking commands sequentially. The CLI holds inspected messages temporarily in AMQP.
- On a database outage or read-only connection, wait for a writable primary before requeueing. Check `pg_is_in_recovery()` and `transaction_read_only` in one transaction.
- Before finalizing, stop publication at the source and wait for both queues to drain, including unacknowledged messages. Broker statistics can lag.

## Adding an event type

1. Document the AMQP `type`, routing key, payload, and `messageId` in README.
2. Add the Zod schema, command, and handler. Define the idempotency key and redelivery behavior.
3. Register the pattern in the RMQ configuration and controller. Add the binding in `definitions.json`.
4. Define transaction behavior, parking reasons, metrics, and the support response.
5. Add the event to the demo producer and update DECISIONS.md. Verify the new behavior.

## Ask a human first

- Changing public contracts or payout behavior.
- Deleting data or connecting a live notification channel.
- Changing queue arguments on an existing broker.

## Done means

- `yarn lint` and `yarn test` pass.
- Web and consumer are healthy. Run the demo producer and verify `GET /api/v1/tournaments/demo-cup/leaderboard` using the README Quick start.
- The docs reflect the changed behavior.
