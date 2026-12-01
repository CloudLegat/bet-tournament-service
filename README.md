# Bet Tournament

**AI engineering stack:** Hermes · Omnigent · Claude Code · Codex · Jev · Hindsight · SkillState

The service scores settled bets, handles rollbacks, serves a top-100 leaderboard, and freezes standings for payouts.
Built with TypeScript and NestJS, with RabbitMQ for events and PostgreSQL for scores.

## Highlights

- **Idempotent at-least-once processing.** Settlements deduplicate against the bet ledger. Rollbacks also deduplicate by a stable delivery ID. The consumer acknowledges applied deliveries after the scoring transaction commits. [ADR 09](DECISIONS.md#adr-09--what-delivery-guarantee-can-the-service-provide)
- **Rollback in any order.** Rollback before settlement, duplicates, replays and concurrent settle/rollback (50 concurrent pairs tested) all end in the correct score. An atomic UPSERT records the rollback. The transaction recomputes the player’s points and tie-break time from the remaining active bets. [ADR 04](DECISIONS.md#adr-04--how-do-rollback-and-correction-interact) · [ADR 11](DECISIONS.md#adr-11--how-should-settlement-and-rollback-run-concurrently)
- **Exact money math.** Amounts arrive as decimal strings and are stored as PostgreSQL `numeric(30,8)`; scoring runs on `bigint` fixed-point and points are stored as `bigint` micropoints. No floats on the money path. [ADR 01](DECISIONS.md#adr-01--what-counts-as-a-won-bet)
- **Retries, DLQ and monitoring.** A delivery limit dead-letters repeated failures into a parking queue. The monitoring profile defines alerts for support, developers and the prize owner. [ADR 13](DECISIONS.md#adr-13--how-should-rabbitmq-handle-retries)
- **Parking runbook.** Every bet parking reason has an operator action. Finalization requires the bet and parking queues to be drained. [ADR 07](DECISIONS.md#adr-07--how-should-rejected-events-be-handled) · [DLQ runbook](#dlq-runbook)
- **Transactional outbox.** The snapshot or adjustment commits with its outbox event. The consumer publishes in commit order, and the prize service deduplicates by message ID. [ADR 10](DECISIONS.md#adr-10--transactional-outbox-for-finalization-events)
- **Multi-tournament data model.** Ledger and standings data are scoped to the tournament. The installation shares one ordered outbox with globally unique event IDs. [ADR 15](DECISIONS.md#adr-15--how-is-tournament-data-isolated)
- **Explicit Architecture.** My default for every service, learned from an experienced CTO: Clean Architecture built from time-proven, business-born practices that developers who know Martin and, above all, AI agents work with well. [ADR 08](DECISIONS.md#adr-08--why-explicit-architecture)
- **Production standards.** Strict lint rules from my projects, tests against real PostgreSQL and RabbitMQ, monitoring and alerting out of the box. [ADR 23](DECISIONS.md#adr-23--production-ready-by-default)

I measured last-place requests at **11.63 ms p50 / 16.69 ms p95** for 10,000 players and **36.73 ms p50 / 58.65 ms p95** for 100,000. [Method](DECISIONS.md#adr-12--should-the-leaderboard-have-a-separate-store) · [Scaling to 10x](DECISIONS.md#adr-16--scaling-to-10x)

## Quick start

```bash
cd ops/docker
docker compose up -d --build postgres rabbitmq migrate
docker compose wait migrate
docker compose run --rm app yarn cli tournament:register
docker compose up -d --build --wait
docker compose run --rm app yarn cli producer --players 5 --bets 20 --scenario all
curl -H 'X-Player-Id: player-1' http://localhost:3210/api/v1/tournaments/demo-cup/leaderboard
```

The migration job uses the schema owner. The CLI registers the demo tournament before web and consumer start. Points appear as the consumer processes the events. `docker compose --profile monitoring up -d` adds Grafana on port 3316 (dashboard "Bet Tournament"), Prometheus on 9096 and Alertmanager on 9097; RabbitMQ management is on 15676. Configure the Slack webhooks listed in `ops/docker/.env.example` to deliver notifications.

## Development

From the repository root, run `yarn install`, `yarn lint`, `yarn test`, and `yarn build`. Integration tests need a Docker daemon for Testcontainers.
Without local Node, use `cd ops/docker && docker compose run --rm app yarn <script>`. Process configuration lives in `ops/docker/*.env`. Compose disables PostgreSQL TLS for the local stack. For other environments, PostgreSQL TLS verifies the server by default and accepts an optional PEM CA in `DB_SSL_CA`. Provision the four service roles from [the database initialization script](ops/docker/postgres/init-db-schema.sql) before running migrations outside Compose.

## Architecture

Web, consumer, and CLI share one codebase. PostgreSQL is the source of truth for standings. [Process boundaries](DECISIONS.md#adr-14--why-separate-web-consumer-and-cli)
### C4 Level 2 · Containers

```mermaid
flowchart LR
    Gateway["Gaming gateway"] -->|"HTTPS · leaderboard"| Web
    Bets["Betting source"] -->|"AMQP · bet events"| Rabbit
    Support["Support / prize owner"] -->|"Operator commands"| Cli
    Rabbit -->|"AMQP · tournament.finalized, standings_adjusted"| Prizes["Prize service"]
    subgraph Service["Tournament service"]
      Web["Web · NestJS / Fastify"] -->|"Top players, rank, and status from one snapshot"| Pg[("PostgreSQL · bets, standings, outbox")]
      Rabbit[("RabbitMQ · events, parking, tournament.events")] -->|"AMQP delivery"| Consumer["Consumer · NestJS RMQ"]
      Consumer -->|"Settlement and rollback transactions"| Pg
      Consumer -->|"Parking and outbox relay with confirms"| Rabbit
      Cli["CLI · nestjs-console"] -->|"Publish / redrive"| Rabbit
      Cli -->|"Management API · queue checks at finalization"| Rabbit
      Cli -->|"Register, finalize, resettle, review adjustments"| Pg
      Prom["Prometheus"] -->|"Metrics"| Web & Consumer
      Prom -->|"Broker topology metrics"| Rabbit
      Grafana["Grafana"] --> Prom --> Alertmanager["Alertmanager"]
    end
    Alertmanager -->|"Slack webhook"| Support
```

### C4 Level 3 · Consumer components

```mermaid
flowchart LR
    Broker[("RabbitMQ")] --> RMQ
    subgraph Consumer["Consumer"]
      RMQ["RMQ transport · deserializer"] --> Controller["BetEventsController · Zod / ack"]
      Controller --> Handlers["CQRS · ApplyBetSettled / ApplyBetRollback"] --> Domain["Domain · TournamentWindow, DecimalAmount, Points, LedgerBet"]
      Controller --> Metrics["PrometheusTournamentMetricsAdapter"] & Parking["ParkingPublicationAdapter"]
      Handlers --> Config["Tournament and exchange-rate adapters"] & Ledger["ScoreLedgerUnitOfWorkAdapter"]
      Relay["OutboxRelayService"]
    end
    Parking -->|"Confirm publish"| Broker
    Relay -->|"Confirm publish"| Broker
    Ledger --> PostgreSQL[("PostgreSQL")]
    Relay --> PostgreSQL
```

## API

`GET /api/v1/tournaments/{tournamentId}/leaderboard` returns the tournament and top 100. The optional `X-Player-Id` header adds the player's rank, even outside the top 100. An unknown tournament returns 404 `RESOURCE_DOES_NOT_EXIST`. An unsupported method returns 405 with an `Allow` header. [Ranking decision](DECISIONS.md#adr-06--how-should-players-with-equal-points-rank)

Swagger UI is served at `/api`. It documents the leaderboard, web and consumer readiness, and metrics operations, including their parameters and responses. `GET /metrics` uses the dedicated metrics listener. The consumer listener also serves `GET /ready`, which checks for an open subscription channel and a successful round-trip to writable PostgreSQL.

Leaderboard responses use `status`, `http_code`, `meta`, and `payload`. Success returns data in `payload`. Errors return an empty `payload` array and the reason in `meta.reason`. A curl request with `X-Player-Id: bad,id` returns HTTP 400.

```json
{
  "http_code": 400,
  "meta": {
    "reason": "VALIDATION_ERROR",
    "validation_error": [
      {
        "code": "invalid_format",
        "expected": "^[A-Za-z0-9._:-]{1,64}$",
        "message": "Malformed X-Player-Id",
        "path": [
          "headers",
          "X-Player-Id"
        ]
      }
    ]
  },
  "payload": [],
  "status": "error"
}
```

## Events

Both bet events use the task schema `{ betId, playerId, currency, stake, winAmount, settledAt }`:

- `bet.settled`

  ```json
  {
    "betId": "bet-001",
    "playerId": "player-1",
    "currency": "BTC",
    "stake": "0.00001000",
    "winAmount": "0.00001234",
    "settledAt": "2026-11-30T18:30:00+01:00"
  }
- `bet.rollback` accepts the same fields and requires `betId` and `playerId`. It uses `rolledBackAt`, then the AMQP `timestamp`, then receipt time for ordering. If AMQP `messageId` is absent, the service uses a SHA-256 hash of the routing key and raw body as the rollback ID.

Publish JSON to `bets` using the event name for AMQP `type` and the routing key. The key is the fallback when `type` is absent. Use `bet.settled:<betId>` for settlement `messageId`. Give each cancellation its own rollback `messageId` and preserve it and its timestamps on retries.
Use 1–64 characters for `betId`. `playerId` matches `^[A-Za-z0-9._:-]{1,64}$` and currency matches `^[A-Z0-9]{3,10}$`.
Amounts are decimal strings with up to 22 integral and eight fractional digits; `stake` may be `0` for free bets. Timestamps are ISO 8601 with a zone, stored to microsecond precision.
A bet is in the window if settled at or after `startsAt` and strictly before `endsAt`. [Event contract decision](DECISIONS.md#adr-03--what-does-the-event-contract-need-to-specify)

The service publishes `tournament.finalized` and `tournament.standings_adjusted` to the `tournament.events` exchange with the outbox ID as `messageId`. A tie-break change can produce a zero-point adjustment. RabbitMQ dead-letters exhausted prize deliveries to `prizes.tournament-events.parking`.

## Incident response

### DLQ handling

| Parking reason | Player impact | Alert owner | Action |
| --- | --- | --- | --- |
| `unknown_currency` | Win has yet to earn points | Support | Get the prize owner’s approval, register the added rate, recreate web and consumer with the same rates, and redrive |
| `invalid_payload` | Settlement or rollback was rejected | Support | Verify a corrected event, then discard the original with a note |
| `unknown_type` | The requested action was unrecognized | Support | Verify a replacement with the correct AMQP type, then discard the original |
| `payload_conflict` | A settlement differs, needs reinstatement, or has an ambiguous rollback | Support | Inspect with `parking:show`. Confirm a settlement proposal before resettling. For an older rollback, confirm the cancellation and request a fresh event or discard the case with a note |
| `player_mismatch` | The stored score stays unchanged | Support | Verify both IDs with the betting team and confirm the replacement before discarding |
| `unclassified` | Score impact is unknown | Support | Escalate the case and record the decision after investigation |
| `delivery_limit` | Repeated failure interrupted processing | Dev on-call | Fix the underlying issue, then redrive |

### Operator commands

```bash
yarn cli tournament:register
yarn cli parking:list
yarn cli parking:show --case-id '<case-id>'
yarn cli parking:redrive --reason unknown_currency
yarn cli parking:discard --case-id '<case-id>' --note '<reason>'
yarn cli parking:resettle --case-id '<case-id>' --by '<operator>' --note '<decision>'
yarn cli tournament:finalize --by '<prize owner>' --note '<decision>'
yarn cli tournament:adjustments --tournament-id '<tournament-id>'
yarn cli tournament:review-adjustments --tournament-id '<tournament-id>' --ids 1,2 --by '<prize owner>' --note '<decision>'
```

For an unknown currency, add the approved entry to `TOURNAMENT_RATES` for all processes and run `tournament:register` with those rates. Recreate web and consumer with the same configuration, then redrive. Existing rates are immutable.

Before resettling, compare the parked and current ledger revisions from `parking:show`. If the ledger changed, request a fresh proposal from the betting team and discard the stale case with a note. An explicit `x-resettle-request: true` can reinstate a bet even if its rollback arrived before its first settlement.

Review only the adjustment IDs you inspected. The command reports the IDs it closed and any unknown or already reviewed IDs.

In the runtime image run the same commands as `node dist/src/cli.js <command>`. Pay after the prize service has received the final snapshot, parking is resolved, and `tournament:adjustments` lists nothing open for that tournament.

## How it was built

I own the architecture, the decisions and the quality bar. Agents write and check the code; I review every round and send it back until it meets that bar.

What I check myself in each round, starting with the places where agents usually slip:
- money: exact decimal and fixed-point arithmetic end to end, column types, rounding, currency conversion;
- concurrency: races between settlement and rollback, lock order, atomic updates, what happens when two consumers touch one player;
- delivery semantics: idempotency, redelivery, ordering, ack after commit, the outbox and its crash windows;
- the task contract: every event and header exactly as the task defines them, including the cases a reviewer will try first;
- failure paths and business behaviour: what happens to every failed event, who is alerted, when prizes can be paid;
- architecture: identical to my reference services, no layer deviations and no hacks;
- documentation for its reader, developer experience from a fresh clone, and what a reviewer sees first.

Hermes is the persistent lead: it studies the references, plans and divides work, checks results and escalates decisions to me.
Omnigent hosts isolated worker and reviewer sessions; Hermes starts them and collects their results.
Jev classifies tasks and suggests a worker; I decide low-confidence cases and my choice is recorded.
Work is assigned by model, not by tool: in Codex, Sol writes the code and Astra reviews it; in Claude Code, Opus reviews the plan and the code.

Memory has three layers, each for a different horizon:
- Hindsight is long-term project memory: decisions, outcomes and my corrections in a per-project bank on a local model, so a new session starts from what was already decided.
- SkillState is task state with checkpoints: goal, scope, worker sessions, evidence and the next step, so work resumes exactly where it stopped after a restart or a context overflow.
- Skills are procedural memory: how I want this kind of work done. Every correction I make becomes a rule there, so the next project does not repeat the mistake.

Context hygiene is deliberate: a worker that has been compacted twice is retired, and a fresh session gets a self-contained brief.

Reviews run on different models from the author, each with a technical and a business pass. The plan review found the lost-rollback race before any code existed; a later review caught that `bet.rollback` must accept the task's own event schema; the final review went through my checklist of consistency, fault tolerance, security, architecture, observability and scaling. Everything found was fixed before the final gate.

[DECISIONS.md](DECISIONS.md) · [AGENTS.md](AGENTS.md)
