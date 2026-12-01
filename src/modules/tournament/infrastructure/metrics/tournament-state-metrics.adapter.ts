import { Inject, Injectable } from '@nestjs/common'
import { Gauge } from '@prometheus-io/client'
import { DataSource } from 'typeorm'

import { TOURNAMENT_PORT, type TournamentPort } from '@/modules/tournament/application/ports/tournament.port'
import { DatabaseModule } from '@/platform/database/database.module'
import { PrometheusMetrics } from '@/platform/metrics/prometheus/prometheus-metrics.module'

interface StateRow {
  oldest_pending_seconds: number | null
  open_adjustments: { count: number, tournament_id: string }[]
  pending_events: number
  score_drift_players: number
}

@Injectable()
export class TournamentStateMetricsAdapter {
  public constructor(
    metrics: PrometheusMetrics,
    @DatabaseModule.InjectDataSource() dataSource: DataSource,
    @Inject(TOURNAMENT_PORT) tournament: TournamentPort,
  ) {
    const registers = [metrics.registry]
    let state: Promise<StateRow | undefined> | undefined
    const read = async (): Promise<StateRow | undefined> => {
      state ??= dataSource.query<StateRow[]>(`
        WITH ledger_totals AS (
          SELECT player_id, sum(points) AS points
          FROM main.bet_scores
          WHERE tournament_id = $1 AND status = 'settled' AND points > 0
          GROUP BY player_id
        ), standings AS (
          SELECT player_id, points FROM main.player_scores WHERE tournament_id = $1
        )
        SELECT
          (SELECT count(*)::int FROM ledger_totals FULL JOIN standings USING (player_id)
           WHERE COALESCE(ledger_totals.points, 0) <> COALESCE(standings.points, 0)) AS score_drift_players,
          (SELECT COALESCE(jsonb_agg(counts), '[]'::jsonb)
           FROM (
             SELECT tournament.id AS tournament_id, count(adjustment.id)::int
             FROM main.tournaments AS tournament
             LEFT JOIN main.post_final_adjustments AS adjustment
               ON adjustment.tournament_id = tournament.id AND adjustment.reviewed_at IS NULL
             GROUP BY tournament.id
           ) AS counts) AS open_adjustments,
          (SELECT count(*)::int FROM main.outbox_events WHERE published_at IS NULL) AS pending_events,
          (SELECT extract(epoch FROM now() - min(created_at))::float FROM main.outbox_events WHERE published_at IS NULL) AS oldest_pending_seconds
      `, [tournament.tournament.id]).then(([row]) => row, () => undefined).finally(() => {
        state = undefined
      })

      return state
    }

    new Gauge({
      async collect() {
        const row = await read()
        if (row !== undefined) this.set(row.score_drift_players)
      },
      help: 'Players whose total points differ from their active bet ledger in the configured tournament',
      name: 'tournament_score_drift_players',
      registers,
    })
    new Gauge({
      async collect() {
        const row = await read()
        if (row === undefined) return
        for (const adjustment of row.open_adjustments) this.set({ tournament_id: adjustment.tournament_id }, adjustment.count)
      },
      help: 'Post-final adjustments awaiting prize-owner review by tournament',
      labelNames: ['tournament_id'],
      name: 'tournament_post_final_adjustments_open',
      registers,
    })
    new Gauge({
      async collect() {
        if (await read() !== undefined) this.setToCurrentTime()
      },
      help: 'Unix seconds of the last successful outbox state read',
      name: 'tournament_outbox_last_observation_seconds',
      registers,
    })
    new Gauge({
      async collect() {
        const row = await read()
        if (row !== undefined) this.set(row.pending_events)
      },
      help: 'Outbox events not yet confirmed by RabbitMQ',
      name: 'tournament_outbox_pending_events',
      registers,
    })
    new Gauge({
      async collect() {
        const row = await read()
        if (row !== undefined) this.set(row.oldest_pending_seconds ?? 0)
      },
      help: 'Age of the oldest unpublished outbox event',
      name: 'tournament_outbox_oldest_pending_seconds',
      registers,
    })
  }
}
