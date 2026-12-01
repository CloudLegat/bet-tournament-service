import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { Err, Ok, type Result } from 'oxide.ts'

import type { CurrencyRatesPort } from '@/modules/tournament/application/ports/currency-rates.port'
import type {
  BetScoreError,
  LedgerResult,
  ResettlementError,
  ScoreLedgerUnitOfWorkPort,
  SettlementScore,
} from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { ApplyBetSettledCommand } from '@/modules/tournament/application/commands/apply-bet-settled.command'
import { PointsOverflowError } from '@/modules/tournament/application/errors/points-overflow.error'
import { UnknownCurrencyError } from '@/modules/tournament/application/errors/unknown-currency.error'
import { CURRENCY_RATES_PORT } from '@/modules/tournament/application/ports/currency-rates.port'
import { SCORE_LEDGER_UNIT_OF_WORK_PORT } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { BetScore } from '@/modules/tournament/domain/bet-score'
import { convertToPoints } from '@/modules/tournament/domain/currency-conversion'
import { Timestamp } from '@/modules/tournament/domain/timestamp'

@CommandHandler(ApplyBetSettledCommand)
export class ApplyBetSettledCommandHandler implements ICommandHandler<ApplyBetSettledCommand, Result<LedgerResult, ResettlementError>> {
  public constructor(
    @Inject(SCORE_LEDGER_UNIT_OF_WORK_PORT) private readonly ledger: ScoreLedgerUnitOfWorkPort,
    @Inject(CURRENCY_RATES_PORT) private readonly rates: CurrencyRatesPort,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
  ) {}

  public async execute(command: ApplyBetSettledCommand): Promise<Result<LedgerResult, ResettlementError>> {
    const { correction, event, intent } = command
    const late = this.tournament.tournament.window.isAfterGrace(Timestamp.fromDate(new Date()))
    const calculated = this.calculate(event)
    const tournamentId = this.tournament.tournament.id
    const result = correction === undefined
      ? await this.ledger.settle({ calculated, event, intent, tournamentId })
      : await this.ledger.resettle({ calculated, decision: correction, event, intent, tournamentId })

    return result.map((change) => ({ change, late: late && change === 'applied' }))
  }

  private calculate(event: ApplyBetSettledCommand['event']): Result<SettlementScore, BetScoreError> {
    if (!this.tournament.tournament.window.contains(event.settledAt)) return Ok({ rate: null, score: BetScore.ignored() })
    const rate = this.rates.get(event.currency)
    if (rate === undefined) return Err(new UnknownCurrencyError())
    const points = convertToPoints(event.winAmount, rate)

    return points === undefined ? Err(new PointsOverflowError()) : Ok({ rate, score: BetScore.settled(points) })
  }
}
