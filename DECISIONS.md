# Architecture decisions

## ADR 01 · What counts as a won bet?

The task awards one point per USD of a won bet without defining whether that means gross return or net profit. A third reading is the stake of a winning bet. I rejected it because it ignores odds (equal stakes at 1.01 and 10.0 would score the same) and leaves the event’s `winAmount` unused, even though that field records the gross return the player actually won.

I score the gross `winAmount`, including returned stake, and give losses zero points. Convert inputs to `bigint` at a scale of `10⁸` and store integer micropoints at a scale of `10⁶`. Conversion truncates fractions of a micropoint. The API rounds down to two decimal places, while ranking uses the full stored precision.

The betting source is expected to send `bet.rollback` for voids and pushes. A push sent as settled earns points like any other return. Gross scoring can reward low-odds hedging, so minimum odds, minimum stakes, and anti-hedging rules belong to the prize owner.

## ADR 02 · When do configured exchange rates apply?

A configured rate determines the points for every eligible settlement, including events that are queued or replayed.

I require a USD rate of exactly 1 and keep each registered currency rate immutable. The tournament ID, name, window, grace period, and rates are required. I register them with `tournament:register`, which can add currencies while the tournament is active. Web, consumer, and ordinary CLI commands verify the registered values on startup. Store the applied rate and points on each bet and recompute the player total from active awards after rollback. Check the tournament window first. An out-of-window bet is recorded as `ignored_out_of_window` with zero points and `rate_used = NULL`, even if the currency is unknown. Rollback changes it to `rolled_back`.

The prize owner approves new currency rates. Run `tournament:register` with the added rate and recreate web and consumer with the same configuration before redriving parked events. A change to an existing rate requires a new tournament.

## ADR 03 · What does the event contract need to specify?

The task gives one schema for both events, `{ betId, playerId, currency, stake, winAmount, settledAt }`, without the dispatch, numeric encoding, or how a rollback orders against replays.

Use AMQP `type` or the routing key for event identity. `bet.settled` requires every field. `bet.rollback` accepts the same fields and requires only `betId` and `playerId`; the stored ledger, not the rollback's amounts, decides what to reverse. A rollback may add `rolledBackAt` for replay ordering; without it the AMQP `timestamp` is used, then receipt time. When AMQP `messageId` is absent, I use a SHA-256 hash of the routing key and raw body as the rollback ID. Amounts are decimal strings, and a zero stake is valid so free-bet wins score. The [event examples and validation rules](README.md#events) also define the shared AMQP and HTTP player ID format.

Decimal strings protect precision before conversion. Producers that send JSON numbers are parked as `invalid_payload`, and a source timestamp lets the service order distinct cancellations that arrive out of order.

## ADR 04 · How do rollback and correction interact?

Rollbacks can arrive before settlements or replay after an operator correction. A settlement and its rollback may also disagree on the player.

A rollback before settlement creates a tombstone. Resettlement preserves the rollback IDs and `last_rollback_at`. An already recorded ID is a no-op. An older rollback against an already rolled-back bet is a no-op. An older rollback with a distinct ID against a reinstated settlement goes to parking as `payload_conflict` for review. Distinct identified rollbacks can share the same timestamp. A player mismatch goes to parking without changing the score. Redelivery of the same settlement after rollback is a no-op. A different result, or an explicit reinstatement request sent as `bet.settled` with the boolean AMQP header `x-resettle-request: true`, is parked for `parking:resettle`, including a reinstatement for a bet that was only ever rolled back. I bind the proposal to the ledger revision observed at parking. The approval checks that revision under the bet lock and records before-and-after revisions.

This preserves the history behind a corrected score. A stale proposal requires a fresh review. Sources preserve message IDs and timestamps across redelivery.

## ADR 05 · When are the standings final enough to pay prizes?

The task leaves the scoring window, tolerance for late events, and payout cutoff open. Accepted events can still be in flight when the tournament ends.

Count bets settled at or after `startsAt` and strictly before `endsAt`. The grace period gives the feed time to catch up. After grace, `tournament:finalize` checks the main and parking queues for outstanding messages and verifies a consumer is present, then freezes the standings and writes `tournament.finalized` to the outbox in one transaction ([ADR 10](#adr-10--transactional-outbox-for-finalization-events)). A later change to points or the tie-break time records a live ranking adjustment and a `tournament.standings_adjusted` event. The prize team lists open adjustments with `tournament:adjustments` and closes the IDs it has reviewed with `tournament:review-adjustments --ids`.

Payout requires `final` and zero open adjustments. Broker statistics can lag, so an accepted event can miss the snapshot. In production I would agree on source sequence numbers and a cutoff, then verify all events through the cutoff were processed before freezing the standings.

## ADR 06 · How should players with equal points rank?

The endpoint needs the top 100 and a rank for the requesting player, including players outside the returned list.

Sort by exact points descending, then by the earliest `reached_at`, then by player ID. `reached_at` is the maximum `settledAt` across the player's active bets with positive points. Assign unique positions. Use `X-Player-Id` from the trusted gateway to look up the requesting player's rank.

The ordering is deterministic across redelivery and reprocessing. A rollback may move the tie-break time back, and a player with zero points has no rank. The gateway is responsible for deriving the player ID from the authenticated JWT and overwriting the incoming header.

## ADR 07 · How should rejected events be handled?

An invalid event or an unknown type or currency needs to be visible and actionable without blocking later deliveries.

Put rejected events in parking with a reason and a case ID. The CLI can derive a case ID for broker dead letters that lack one. Alerts route queue issues to support and infrastructure failures to developers. The support CLI can inspect cases, replay eligible events, and record a discard or resettlement.

The original event is acknowledged only after parking is confirmed. A crash between confirm and acknowledgment can leave duplicates, and cases requiring a business decision remain open until an operator resolves them.

## ADR 08 · Why Explicit Architecture?

The service combines scoring policy, SQL transactions, AMQP delivery, HTTP, and operator commands. Changes to the transport or storage should leave the scoring policy isolated.

I chose Explicit Architecture because it is an implementation of Clean Architecture that combines time-proven practices with, most importantly, practices that grew out of business needs. An experienced CTO taught me the approach. Developers who have read Martin work well with it, and most importantly, so do agents.

Explicit boundaries help keep rules and contracts in predictable locations. Ports and adapters add wiring compared with placing the same behavior in a single service class.

## ADR 09 · What delivery guarantee can the service provide?

A broker acknowledgment and a PostgreSQL commit are separate operations, so the system cannot guarantee exactly-once delivery end to end.

Use at-least-once delivery with settlement idempotency keyed by `betId` and rollback deduplication by delivery ID within each bet. Apply the ledger and player total changes in one transaction per event and ACK only after COMMIT. Replayed deliveries consult the stored result and rollback state.

A crash after commit may trigger redelivery. Reprocessing adds work, but the known event does not award or remove points again. On graceful shutdown, Nest closes the channels and RabbitMQ takes back unacknowledged messages.

```mermaid
sequenceDiagram
    participant P as Producer
    participant R as RabbitMQ
    participant C as Consumer
    participant D as PostgreSQL
    P->>R: publish bets (mandatory)
    R-->>P: publisher confirm
    R->>C: Deliver with manual acknowledgment
    alt Valid event
      C->>D: BEGIN READ COMMITTED
      C->>D: Lock the bet and update the player's total
      D-->>C: COMMIT
      C-->>R: ack
    else Permanent error
      C->>R: publish tournament.dlx with x-parking-reason
      R-->>C: confirm after routing to parking
      C-->>R: ack original event
    else Transient error
      opt PostgreSQL unavailable
        C->>D: Check that the primary accepts writes
      end
      C-->>R: nack with requeue
      alt Retries remain
        R->>C: Redelivery
      else Delivery limit reached
        R->>R: At-least-once dead-lettering to parking with x-death
      end
    end
    opt Channel closes before ack
      R->>C: Redelivery
      C->>D: Check stored betId and state
      D-->>C: No score change needed
      C-->>R: ack
    end
```

## ADR 10 · Transactional outbox for finalization events

The prize service must learn about every finalization and every post-final adjustment. Publishing after the database commit can lose the event on a crash; publishing before it can announce standings that were rolled back.

Write the event to `outbox_events` in the same transaction that freezes the standings or records the adjustment, following the outbox in my showcase. The writers serialize sequence assignment until commit. Every five seconds the consumer relay takes a PostgreSQL transaction lock, reads pending rows in sequence, and publishes with confirms to `tournament.events`. A failed publish stops the pass. Confirm waits, PostgreSQL lock waits, and idle relay transactions have timeouts. The outbox row UUID is the AMQP `messageId`.

Delivery is at least once: a crash between confirm and commit republishes the event, so the prize service deduplicates by `messageId`. `OutboxBacklog` and `OutboxRelayFailures` alert developers on an aging backlog, failed relay passes, or stale database observations. `PrizeEventsWaiting` alerts the prize owner if events wait in the prize queue or its parking queue.

## ADR 11 · How should settlement and rollback run concurrently?

Separate rollback UPDATE and tombstone INSERT statements let a concurrent settlement commit between them. The INSERT would do nothing on conflict, leaving the bet scored.

Use atomic UPSERTs for rollback and score accumulation in place of a separate existence check or an advisory lock. Acquire locks in bet-to-player order.

A concurrent settlement is either blocked by the rollback tombstone or reversed by the rollback UPSERT. Writes for the same player still serialize on that player's row. Rollback and resettlement recompute the total and tie-break time using the covering index for active, positive awards. I alert developers when totals drift from the ledger.

## ADR 12 · Should the leaderboard have a separate store?

The top 100 and personal rank need to agree with the ledger while scoring continues.

Serve both from one `REPEATABLE READ READ ONLY` snapshot. The top 100 uses a partial index. An exact last-place rank can scan all positive scores even when the top 100 uses the index. Worst-case rank cost is O(N), and score changes also update the index.

If the rank query becomes a bottleneck, I would cache the top 100 for 1–2 seconds as needed or add a rebuildable Redis ZSET projection. Use absolute `ZADD` updates with monotonic versions to make redelivery safe. `ZINCRBY` would count a replay twice. A Redis projection adds synchronization and requires an explicit tie-ordering scheme that accounts for numeric precision.

I measured last-place requests with Autocannon configured for 30 seconds and 10 concurrent connections. Each request returned the top 100 and the last-ranked player’s position from an active tournament. I sent a 100,000-event burst for each dataset and waited for scoring to finish before measuring HTTP.

| Scored players | p50 | p95 | Requests/s |
| ---: | ---: | ---: | ---: |
| 10,000 | 11.63 ms | 16.69 ms | 824.54 |
| 100,000 | 36.73 ms | 58.65 ms | 257.24 |

Both runs completed without HTTP errors or timeouts.

## ADR 13 · How should RabbitMQ handle retries?

Transient failures need retries, while repeated failures on a single event must surface for operator review.

Use quorum queues with a delivery limit and a parking queue. Enable at-least-once dead-lettering with `reject-publish` and use publisher confirms for application publishes. When PostgreSQL is unavailable, hold prefetched messages and check for a writable primary with backoff from 1 to 30 seconds before requeueing so an outage does not exhaust delivery attempts.

This avoids maintaining a TTL retry ladder. Quorum queues and confirms add overhead, and parking still requires operational follow-up.

## ADR 14 · Why separate web, consumer, and CLI?

HTTP traffic, broker throughput, and operator tasks have different lifecycles and dependencies.

I build all entry points from one codebase. A one-shot job migrates the database as the schema owner. Web uses a read-only database role, the consumer has scoring and relay privileges, and the CLI has operator privileges for registration, parking decisions, and finalization. All service database roles are non-superusers.

Read traffic scales separately from delivery throughput. Web and consumer verify tournament registration on startup, and the consumer checks its subscription and database connection through its readiness endpoint.

## ADR 15 · How is tournament data isolated?

The task describes one tournament, but rerunning it weekly must not mix standings or force a schema change later. The source guarantees globally unique `betId` values, and settlements outside the tournament window score zero.

I scope bets by `(tournament_id, bet_id)`, scores by `(tournament_id, player_id)`, and revisions, decisions, standings, and adjustments by tournament. The `main` schema holds the shared outbox with a global UUID per event and an installation-wide relay and backlog. `tournaments` holds the name, window, grace period, rates, and status. One tournament is active from configuration, and the consumer applies each event to it. Supporting several active tournaments means fanning an event out to each matching tournament in the consumer; the schema, the `GET /api/v1/tournaments/{tournamentId}/leaderboard` contract, and the outbox events stay as they are.

I register a new tournament with `tournament:register` and its configuration. Finished tournaments stay readable through the same route. Queue names are still shared, so tournaments run one after another until the fan-out exists.

## ADR 16 · Scaling to 10x

Today throughput is bounded by one database transaction per event, by row locks on hot players who settle many bets at once, and by the O(N) rank count for a player outside the top 100.

Without code changes, consumer replicas are safe because scoring is an atomic UPSERT keyed by `betId` ([score-ledger-unit-of-work.adapter.ts](src/modules/tournament/infrastructure/database/score-ledger-unit-of-work.adapter.ts)), `RABBITMQ_PREFETCH` raises per-consumer concurrency, and web replicas are stateless. The migration job owns schema changes and the CLI owns registration. The gateway handles rate limiting, including requests that calculate a rank outside the top 100. The next steps already have seams: the [leaderboard read port](src/modules/tournament/application/ports/leaderboard-read.port.ts) can be backed by a rebuildable Redis projection updated with absolute `ZADD` scores, the top 100 can be cached for a second or two, a consistent-hash exchange can partition the bet queue by `playerId` so one consumer owns a hot player, and reads can move to a replica.

Each step trades freshness or operational cost for throughput, so I would take them in that order when measurements call for it.

## Documentation and engineering process

### ADR 17 · Agree on contracts before implementation

I treat the API contract (Swagger/OpenAPI) and the event contracts as the documentation and source of truth, and I agree on them with the integrating teams before implementation. In production, analysts or developers record the agreed contracts in the company wiki (Confluence), alongside the other documentation and runbooks. [ADR 03](#adr-03--what-does-the-event-contract-need-to-specify)

I keep repository docs to README, DECISIONS, and AGENTS, with a one-line CLAUDE.md pointing to AGENTS.md. Extra generated files raise cognitive load for developers and dilute a model's attention.

### ADR 18 · Choose each Markdown structure for its reader

I use cognitive funneling in the README by opening with a short project description and quick start, then linking to details readers can consult as they need them. [AGENTS.md format](https://agents.md/) · [Make a README](https://www.makeareadme.com/)

For AGENTS.md I use the shared format, put commands first, and make boundaries explicit. I treat it as a set of corrections a capable engineer unfamiliar with the repo needs, so discoverable details such as dependency versions stay in their source files. [AGENTS.md format](https://agents.md/) · [GitHub's study of 2,500+ repositories](https://github.blog/ai-and-ml/how-to-write-a-great-agents-md-lessons-from-over-2500-repositories/) · [AGENTS.md file study](https://github.com/willhama/md-file-study)

For DECISIONS.md I record the context, decision, and consequences of significant choices. I order the entries by importance and link to existing detail. This keeps the day-to-day instructions short while preserving the reasons for decisions. [Michael Nygard, Documenting Architecture Decisions (2011)](https://www.cognitect.com/blog/2011/11/15/documenting-architecture-decisions) · [arc42 section 9](https://docs.arc42.org/section-9/)

### ADR 19 · Document commands independently of the runtime

Engineers and agents run the same project commands in different environments.

I document plain Yarn scripts. For the local demo and development I use the pattern from my other projects: `docker-compose.yml` and `docker-compose.override.yml` under `ops/docker`, with process configuration in `ops/docker/*.env` files.

The runtime image takes its configuration from the environment and can run on Kubernetes or another orchestrator. The Compose files provide the local ports, dependencies, and tooling.

### ADR 20 · Keep the reference architecture and lint rules

My showcase and my past role production services establish conventions for code layout and integration boundaries.

I follow the reference architecture without changing the layer or port placement, including the RabbitMQ consumer in infrastructure and the HTTP envelope, filter, and interceptor from my production services. I keep the showcase lint rules and only add the file suffixes this project uses (`query`, `decorator`, `filter`, `interceptor`, `presenter`, and similar). Two choices differ on purpose: metrics use `@prometheus-io/client` because `prom-client` is deprecated in its favour, and response DTOs use `@ApiProperty` classes so Swagger carries a description and example for every field. I am keeping ESLint 9 and its Yarn audit exclusion until I migrate my projects together.

The code follows conventions that developers and agents already know.

### ADR 21 · Review failure paths as business outcomes

A parked event can leave a player's points missing or incorrect. I give each parking reason an alert owner and a support action, and require it to be resolved before payout. [DLQ runbook](README.md#dlq-runbook)

I require a technical and a business pass in code review, plus a second independent review using a different model.

This adds review and support work, but makes it clear who owns a failure and when it is safe to pay prizes.

### ADR 22 · Write the repository documentation in English

The docs serve reviewers, maintainers, and coding agents.

I use English throughout the repository documentation so those readers share one set of instructions and decisions.

I maintain one language edition as the project changes.

### ADR 23 · Production-ready by default

A small script could meet the basic scoring and leaderboard requirements. I want this project to show how I build each service.

I use the same architecture, strict lint rules, tests against real PostgreSQL and RabbitMQ, monitoring, alerting, and support procedures as in my production services. Mutation testing and coverage gates are deliberately off for this assignment.

That adds code beyond the assignment's minimum. I focus tests on costly failures in scoring, concurrent settlement and rollback, parking, and finalization.
