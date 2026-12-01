import { Ok, type Result } from 'oxide.ts'

import type {
  BetScoreError,
  LedgerChange,
  ResettlementError,
  ScoreLedgerUnitOfWorkPort,
  SettlementScore,
} from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'

export class FakeScoreLedgerUnitOfWork implements ScoreLedgerUnitOfWorkPort {
  public readonly calculated: Result<SettlementScore, BetScoreError>[] = []
  public readonly tournamentIds: string[] = []

  public async currentRevision(): Promise<null> {
    return Promise.resolve(null)
  }

  public async resettle(request: Parameters<ScoreLedgerUnitOfWorkPort['resettle']>[0]): Promise<Result<LedgerChange, ResettlementError>> {
    return this.record(request)
  }

  public async rollback(request: Parameters<ScoreLedgerUnitOfWorkPort['rollback']>[0]): Promise<Result<LedgerChange, BetScoreError>> {
    this.tournamentIds.push(request.tournamentId)

    return Promise.resolve(Ok('applied'))
  }

  public async settle(request: Parameters<ScoreLedgerUnitOfWorkPort['settle']>[0]): Promise<Result<LedgerChange, BetScoreError>> {
    return this.record(request)
  }

  private async record({ calculated, tournamentId }: {
    calculated: Result<SettlementScore, BetScoreError>
    tournamentId: string
  }): Promise<Result<LedgerChange, BetScoreError>> {
    this.calculated.push(calculated)
    this.tournamentIds.push(tournamentId)

    return Promise.resolve(calculated.map((score) => score.score.status === 'settled' ? 'applied' : 'ignored'))
  }
}
