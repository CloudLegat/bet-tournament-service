import type { BetRollback } from '@/modules/tournament/application/dto/bet-event.dto'

export class ApplyBetRollbackCommand {
  public constructor(public readonly event: BetRollback, public readonly messageId: string) {}
}
