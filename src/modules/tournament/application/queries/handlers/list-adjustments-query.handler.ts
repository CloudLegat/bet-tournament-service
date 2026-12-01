import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'

import type { PostFinalAdjustment, PostFinalAdjustmentsPort } from '@/modules/tournament/application/ports/post-final-adjustments.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { POST_FINAL_ADJUSTMENTS_PORT } from '@/modules/tournament/application/ports/post-final-adjustments.port'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { ListAdjustmentsQuery } from '@/modules/tournament/application/queries/list-adjustments.query'

@QueryHandler(ListAdjustmentsQuery)
export class ListAdjustmentsQueryHandler implements IQueryHandler<ListAdjustmentsQuery, { adjustments: PostFinalAdjustment[], tournamentId: string }> {
  public constructor(
    @Inject(POST_FINAL_ADJUSTMENTS_PORT) private readonly adjustments: PostFinalAdjustmentsPort,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
  ) {}

  public async execute(query: ListAdjustmentsQuery): Promise<{ adjustments: PostFinalAdjustment[], tournamentId: string }> {
    const tournamentId = query.tournamentId ?? this.tournament.tournament.id
    const adjustments = await this.adjustments.listOpen(tournamentId)

    return { adjustments, tournamentId }
  }
}
