import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { type Result } from 'oxide.ts'

import type { BetScoreError, LedgerResult, ScoreLedgerUnitOfWorkPort } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { ApplyBetRollbackCommand } from '@/modules/tournament/application/commands/apply-bet-rollback.command'
import { SCORE_LEDGER_UNIT_OF_WORK_PORT } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { Timestamp } from '@/modules/tournament/domain/timestamp'

@CommandHandler(ApplyBetRollbackCommand)
export class ApplyBetRollbackCommandHandler implements ICommandHandler<ApplyBetRollbackCommand, Result<LedgerResult, BetScoreError>> {
  public constructor(
    @Inject(SCORE_LEDGER_UNIT_OF_WORK_PORT) private readonly ledger: ScoreLedgerUnitOfWorkPort,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
  ) {}

  public async execute(command: ApplyBetRollbackCommand): Promise<Result<LedgerResult, BetScoreError>> {
    const late = this.tournament.tournament.window.isAfterGrace(Timestamp.fromDate(new Date()))
    const result = await this.ledger.rollback({
      event: command.event, messageId: command.messageId, tournamentId: this.tournament.tournament.id,
    })

    return result.map((change) => ({ change, late: late && change === 'applied' }))
  }
}
