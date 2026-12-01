import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'

import type { AdjustmentReview, PostFinalAdjustment, PostFinalAdjustmentsPort } from '@/modules/tournament/application/ports/post-final-adjustments.port'

import { DatabaseModule } from '@/platform/database/database.module'

interface AdjustmentRow {
  applied_at: Date
  bet_id: string
  delta_points: string
  frozen_position: number | null
  id: string
  player_id: string
  source: string
}

@Injectable()
export class PostFinalAdjustmentsAdapter implements PostFinalAdjustmentsPort {
  public constructor(@DatabaseModule.InjectDataSource() private readonly dataSource: DataSource) {}

  public async listOpen(tournamentId: string): Promise<PostFinalAdjustment[]> {
    const rows = await this.dataSource.query<AdjustmentRow[]>(`
      SELECT id::text, bet_id, player_id, (delta_micro_points::numeric / 1000000)::numeric(30,6)::text AS delta_points,
        frozen_position, source, applied_at
      FROM main.post_final_adjustments
      WHERE tournament_id = $1 AND reviewed_at IS NULL
      ORDER BY id
    `, [tournamentId])

    return rows.map((row) => ({
      appliedAt: row.applied_at.toISOString(),
      betId: row.bet_id,
      deltaPoints: row.delta_points,
      frozenPosition: row.frozen_position,
      id: row.id,
      playerId: row.player_id,
      source: row.source,
    }))
  }

  public async review({ adjustmentIds, by, note, tournamentId }: Parameters<PostFinalAdjustmentsPort['review']>[0]): Promise<AdjustmentReview> {
    const reviewed = await this.dataSource.query<{ id: string }[]>(`
      WITH reviewed AS (
        UPDATE main.post_final_adjustments
        SET reviewed_at = clock_timestamp(), reviewed_by = $2, review_note = $3
        WHERE tournament_id = $1 AND reviewed_at IS NULL AND id = ANY($4::bigint[])
        RETURNING id
      )
      SELECT id::text FROM reviewed ORDER BY reviewed.id
    `, [tournamentId, by, note, adjustmentIds])
    const closedIds = reviewed.map(({ id }) => id)
    const unknownOrStaleIds = [...new Set(adjustmentIds)].filter((id) => !closedIds.includes(id))

    return { closedIds, tournamentId, unknownOrStaleIds }
  }
}
