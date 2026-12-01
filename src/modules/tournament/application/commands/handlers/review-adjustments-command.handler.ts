import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'

import type { AdjustmentReview, PostFinalAdjustmentsPort } from '@/modules/tournament/application/ports/post-final-adjustments.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { ReviewAdjustmentsCommand } from '@/modules/tournament/application/commands/review-adjustments.command'
import { POST_FINAL_ADJUSTMENTS_PORT } from '@/modules/tournament/application/ports/post-final-adjustments.port'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'

@CommandHandler(ReviewAdjustmentsCommand)
export class ReviewAdjustmentsCommandHandler implements ICommandHandler<ReviewAdjustmentsCommand, AdjustmentReview> {
  public constructor(
    @Inject(POST_FINAL_ADJUSTMENTS_PORT) private readonly adjustments: PostFinalAdjustmentsPort,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
  ) {}

  public async execute({ adjustmentIds, by, note, tournamentId }: ReviewAdjustmentsCommand): Promise<AdjustmentReview> {
    return this.adjustments.review({ adjustmentIds, by, note, tournamentId: tournamentId ?? this.tournament.tournament.id })
  }
}
