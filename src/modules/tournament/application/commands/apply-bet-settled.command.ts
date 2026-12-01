import type { BetSettled } from '@/modules/tournament/application/dto/bet-event.dto'
import type { CorrectionDecision } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import type { SettlementIntent } from '@/modules/tournament/domain/ledger-bet'

export class ApplyBetSettledCommand {
  public constructor(
    public readonly event: BetSettled,
    public readonly intent: SettlementIntent = 'settlement',
    public readonly correction?: CorrectionDecision,
  ) {}
}
