import { Injectable } from '@nestjs/common'
import { Err, Ok, type Result } from 'oxide.ts'
import { DataSource } from 'typeorm'

import type { FreezeError, StandingsSnapshotPort } from '@/modules/tournament/application/ports/standings-snapshot.port'

import { TOURNAMENT_FINALIZED_EVENT, type TournamentFinalizedEvent } from '@/modules/tournament/application/dto/tournament-event.dto'
import { TournamentAlreadyFinalizedError } from '@/modules/tournament/application/errors/tournament-already-finalized.error'
import { DatabaseModule } from '@/platform/database/database.module'
import { TOURNAMENT_EVENTS_EXCHANGE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'

import { STANDINGS_ORDER } from './standings-order'

interface FinalizedSnapshot {
  finalized_at: string
  players: number
  top: { player_id: string, points: string, position: number }[]
}

@Injectable()
export class StandingsSnapshotAdapter implements StandingsSnapshotPort {
  public constructor(@DatabaseModule.InjectDataSource() private readonly dataSource: DataSource) {}

  public async freeze({ by, guard, note, tournamentId }: Parameters<StandingsSnapshotPort['freeze']>[0]): Promise<Result<number, FreezeError>> {
    return this.dataSource.transaction('READ COMMITTED', async (manager): Promise<Result<number, FreezeError>> => {
      await manager.query('LOCK TABLE main.bet_scores IN SHARE ROW EXCLUSIVE MODE')
      const drained = await guard()
      if (drained.isErr()) return Err(drained.unwrapErr())
      await manager.query('LOCK TABLE main.outbox_events IN SHARE ROW EXCLUSIVE MODE')
      const [snapshot] = await manager.query<FinalizedSnapshot[]>(`
        WITH finalized AS (
          UPDATE main.tournaments
          SET status = 'final', finalized_at = clock_timestamp(), finalized_by = $2, finalization_note = $3, updated_at = now()
          WHERE id = $1 AND status = 'active'
          RETURNING id, finalized_at
        ), standings AS (
          INSERT INTO main.final_standings (tournament_id, position, player_id, points)
          SELECT finalized.id, row_number() OVER (ORDER BY ${STANDINGS_ORDER}),
            score.player_id, score.points
          FROM main.player_scores AS score JOIN finalized ON score.tournament_id = finalized.id
          WHERE score.points > 0
          RETURNING position, player_id, points
        )
        SELECT to_jsonb(finalized.finalized_at) #>> '{}' AS finalized_at,
          (SELECT count(*)::int FROM standings) AS players,
          COALESCE((
            SELECT json_agg(top_standings ORDER BY position)
            FROM (
              SELECT player_id, (points::numeric / 1000000)::numeric(30,6)::text AS points, position
              FROM standings WHERE position <= 100
            ) AS top_standings
          ), '[]'::json) AS top
        FROM finalized
      `, [tournamentId, by, note])
      if (snapshot === undefined) return Err(new TournamentAlreadyFinalizedError())

      const payload: TournamentFinalizedEvent = {
        finalizedAt: snapshot.finalized_at,
        finalizedBy: by,
        standingsCount: snapshot.players,
        top: snapshot.top.map(({ player_id: playerId, points, position }) => ({ playerId, points, position })),
        tournamentId,
      }
      await manager.query(
        'INSERT INTO main.outbox_events (event_type, exchange_name, payload) VALUES ($1, $2, $3::jsonb)',
        [TOURNAMENT_FINALIZED_EVENT, TOURNAMENT_EVENTS_EXCHANGE, JSON.stringify(payload)],
      )

      return Ok(snapshot.players)
    })
  }
}
