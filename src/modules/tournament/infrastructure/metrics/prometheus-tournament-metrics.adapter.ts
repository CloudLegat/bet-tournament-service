import { Injectable } from '@nestjs/common'
import { Counter, Gauge, Histogram } from '@prometheus-io/client'

import type {
  BetEventType,
  LeaderboardOutcome,
  ParkingReason,
  ProcessingResult,
  TournamentMetricsPort,
} from '@/modules/tournament/application/ports/tournament-metrics.port'
import type { Timestamp } from '@/modules/tournament/domain/timestamp'

import { PrometheusMetrics } from '@/platform/metrics/prometheus/prometheus-metrics.module'

@Injectable()
export class PrometheusTournamentMetricsAdapter implements TournamentMetricsPort {
  private readonly events: Counter<'result' | 'type'>
  private readonly leaderboard: Histogram<'outcome'>
  private readonly leaderboardLastFailure: Gauge
  private readonly outboxFailures: Counter
  private readonly outboxSent: Counter
  private readonly parking: Counter<'reason'>
  private readonly processing: Histogram
  private readonly settledAt: Gauge
  private latestAppliedSettlementAt = 0

  public constructor(metrics: PrometheusMetrics) {
    const registers = [metrics.registry]
    this.events = new Counter({
      help: 'Bet events processed by type and result', labelNames: ['type', 'result'], name: 'tournament_bet_events_total', registers,
    })
    for (const type of ['bet.settled', 'bet.rollback'] as const) {
      for (const result of ['applied', 'noop', 'ignored'] as const) this.events.inc({ result, type }, 0)
    }

    this.parking = new Counter({ help: 'Events confirmed to parking by the consumer', labelNames: ['reason'], name: 'tournament_parked_total', registers })
    this.processing = new Histogram({ help: 'Bet delivery processing time', name: 'tournament_event_processing_seconds', registers })
    this.leaderboard = new Histogram({
      buckets: [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2],
      help: 'Leaderboard request duration by outcome',
      labelNames: ['outcome'],
      name: 'tournament_leaderboard_request_seconds',
      registers,
    })
    this.leaderboardLastFailure = new Gauge({
      help: 'Unix seconds of the most recent leaderboard server error',
      name: 'tournament_leaderboard_last_failure_seconds',
      registers,
    })
    this.settledAt = new Gauge({
      help: 'Newest settledAt in Unix seconds among settlements applied by this process', name: 'tournament_latest_applied_settled_at_seconds', registers,
    })
    this.outboxFailures = new Counter({
      help: 'Outbox relay passes that failed', name: 'tournament_outbox_relay_pass_failures_total', registers,
    })
    this.outboxSent = new Counter({
      help: 'Outbox events confirmed by RabbitMQ and marked published', name: 'tournament_outbox_relay_published_total', registers,
    })
  }

  public appliedSettlement(settledAt: Timestamp): void {
    const timestamp = settledAt.epochMilliseconds / 1000
    if (timestamp <= this.latestAppliedSettlementAt) return
    this.latestAppliedSettlementAt = timestamp
    this.settledAt.set(timestamp)
  }

  public eventProcessed(type: BetEventType | 'unknown', result: ProcessingResult): void {
    this.events.inc({ result, type })
  }

  public outboxPassFailed(): void {
    this.outboxFailures.inc()
  }

  public outboxPublished(count: number): void {
    this.outboxSent.inc(count)
  }

  public parked(reason: ParkingReason): void {
    this.parking.inc({ reason })
  }

  public startEventTimer(): () => void {
    return this.processing.startTimer()
  }

  public startLeaderboardTimer(): (outcome: LeaderboardOutcome) => void {
    const finish = this.leaderboard.startTimer()

    return (outcome) => {
      finish({ outcome })
      if (outcome === 'error' || outcome === 'unavailable') this.leaderboardLastFailure.setToCurrentTime()
    }
  }
}
