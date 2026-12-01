import type { EntityManager } from 'typeorm'

import { Injectable } from '@nestjs/common'
import { Err, Ok, type Result } from 'oxide.ts'
import { DataSource } from 'typeorm'

import type { LeaderboardSnapshot } from '@/modules/tournament/application/dto/leaderboard.dto'
import type { LeaderboardError, LeaderboardReadPort } from '@/modules/tournament/application/ports/leaderboard-read.port'
import type { TournamentStatus } from '@/modules/tournament/application/ports/tournament.port'

import { LeaderboardUnavailableError } from '@/modules/tournament/application/errors/leaderboard-unavailable.error'
import { TournamentNotFoundError } from '@/modules/tournament/application/errors/tournament-not-found.error'
import { Points } from '@/modules/tournament/domain/points'
import { isDatabaseConnectionError } from '@/platform/database/database-connection'
import { DatabaseModule } from '@/platform/database/database.module'

import { STANDINGS_ORDER } from './standings-order'

interface RankedPlayer {
  player_id: string
  points: string
  position: number
}

interface PlayerScore {
  points: string
  reached_at: string
}

interface LeaderboardRow {
  ends_at: Date
  generated_at: Date
  id: string
  me: RankedPlayer | null
  name: string
  starts_at: Date
  status: TournamentStatus
  top: RankedPlayer[]
}

interface LeaderboardRequest {
  playerId: string | undefined
  tournamentId: string
}

@Injectable()
export class LeaderboardReadAdapter implements LeaderboardReadPort {
  public constructor(@DatabaseModule.InjectDataSource() private readonly dataSource: DataSource) {}

  public async get(request: LeaderboardRequest): Promise<Result<LeaderboardSnapshot, LeaderboardError>> {
    try {
      const snapshot = await this.readSnapshot(request)

      return snapshot === undefined ? Err(new TournamentNotFoundError(request.tournamentId)) : Ok(snapshot)
    } catch (error) {
      if (isDatabaseConnectionError(error)) return Err(new LeaderboardUnavailableError(error))
      throw error
    }
  }

  private async readSnapshot(request: LeaderboardRequest): Promise<LeaderboardSnapshot | undefined> {
    if (request.playerId === undefined) return this.snapshot(this.dataSource.manager, { request })

    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      await manager.query('SET TRANSACTION READ ONLY')
      const [player] = await manager.query<PlayerScore[]>(`
        SELECT score.points::text, score.reached_at::text
        FROM main.player_scores AS score
        JOIN main.tournaments AS tournament ON tournament.id = score.tournament_id AND tournament.status = 'active'
        WHERE score.tournament_id = $1 AND score.player_id = $2 AND score.points > 0
      `, [request.tournamentId, request.playerId])

      return this.snapshot(manager, { player, request })
    })
  }

  private async snapshot(manager: EntityManager, { player, request }: {
    player?: PlayerScore | undefined
    request: LeaderboardRequest
  }): Promise<LeaderboardSnapshot | undefined> {
    const { playerId, tournamentId } = request
    const [row] = await manager.query<LeaderboardRow[]>(`
      WITH tournament AS (
        SELECT id, name, starts_at, ends_at, grace_seconds, status FROM main.tournaments WHERE id = $1
      ), top_live AS (
        SELECT player_id, points, reached_at FROM main.player_scores
        WHERE tournament_id = $1 AND points > 0 AND EXISTS (SELECT 1 FROM tournament WHERE status = 'active')
        ORDER BY ${STANDINGS_ORDER}
        LIMIT 100
      ), ranked_top AS (
        SELECT player_id, points::text,
          row_number() OVER (ORDER BY ${STANDINGS_ORDER})::int AS position
        FROM top_live
        UNION ALL
        SELECT player_id, points::text, position FROM main.final_standings
        WHERE tournament_id = $1 AND position <= 100 AND EXISTS (SELECT 1 FROM tournament WHERE status = 'final')
      ), ranked_me AS (
        SELECT $2::varchar AS player_id, $3::text AS points, 1 + (
          SELECT count(*) FROM main.player_scores
          WHERE tournament_id = $1 AND points > 0 AND (
            points > $3::bigint OR (points = $3::bigint AND (reached_at, player_id) < ($4::timestamptz, $2::varchar))
          )
        )::int AS position
        WHERE $3::bigint IS NOT NULL
        UNION ALL
        SELECT player_id, points::text, position FROM main.final_standings
        WHERE tournament_id = $1 AND player_id = $2 AND EXISTS (SELECT 1 FROM tournament WHERE status = 'final')
      )
      SELECT statement_timestamp() AS generated_at, tournament.id, tournament.name, tournament.starts_at, tournament.ends_at,
        CASE WHEN tournament.status = 'final' THEN 'final'
             WHEN statement_timestamp() > tournament.ends_at + tournament.grace_seconds * interval '1 second' THEN 'awaiting_review'
             WHEN statement_timestamp() > tournament.ends_at THEN 'finalizing'
             ELSE 'active' END AS status,
        COALESCE((SELECT json_agg(ranked_top ORDER BY position) FROM ranked_top), '[]') AS top,
        (SELECT row_to_json(ranked_me) FROM ranked_me) AS me
      FROM tournament
    `, [tournamentId, playerId ?? null, player?.points ?? null, player?.reached_at ?? null])

    if (row === undefined) return undefined

    return {
      generatedAt: row.generated_at.toISOString(),
      ...(playerId === undefined ? {} : {
        me: {
          playerId,
          points: Points.format(BigInt(row.me?.points ?? 0)),
          position: row.me?.position ?? null,
        },
      }),
      top: row.top.map((item) => ({
        playerId: item.player_id,
        points: Points.format(BigInt(item.points)),
        position: item.position,
      })),
      tournament: {
        endsAt: row.ends_at.toISOString(),
        id: row.id,
        name: row.name,
        startsAt: row.starts_at.toISOString(),
        status: row.status,
      },
    }
  }
}
