import type { Result } from 'oxide.ts'

import type { BetRollback, BetSettled } from '@/modules/tournament/application/dto/bet-event.dto'
import type { PayloadConflictError } from '@/modules/tournament/application/errors/payload-conflict.error'
import type { PlayerMismatchError } from '@/modules/tournament/application/errors/player-mismatch.error'
import type { PointsOverflowError } from '@/modules/tournament/application/errors/points-overflow.error'
import type { PriorSettlementRequiredError } from '@/modules/tournament/application/errors/prior-settlement-required.error'
import type { StaleParkingCaseError } from '@/modules/tournament/application/errors/stale-parking-case.error'
import type { UnknownCurrencyError } from '@/modules/tournament/application/errors/unknown-currency.error'
import type { BetScore } from '@/modules/tournament/domain/bet-score'
import type { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'
import type { SettlementIntent } from '@/modules/tournament/domain/ledger-bet'

export const SCORE_LEDGER_UNIT_OF_WORK_PORT = Symbol('SCORE_LEDGER_UNIT_OF_WORK_PORT')

export type BetScoreError = PayloadConflictError | PlayerMismatchError | PointsOverflowError | UnknownCurrencyError
export type ResettlementError = BetScoreError | PriorSettlementRequiredError | StaleParkingCaseError

export type LedgerChange = 'applied' | 'ignored' | 'noop'

export interface LedgerResult {
  change: LedgerChange
  late: boolean
}

export interface SettlementScore {
  rate: DecimalAmount | null
  score: BetScore
}

export interface CorrectionDecision {
  by: string
  caseKey: string
  messageId: string | undefined
  note: string
  parkedRevision: number | undefined
}

export interface ScoreLedgerUnitOfWorkPort {
  currentRevision(request: { betId: string, tournamentId: string }): Promise<number | null>
  resettle(request: {
    calculated: Result<SettlementScore, BetScoreError>
    decision: CorrectionDecision
    event: BetSettled
    intent: SettlementIntent
    tournamentId: string
  }): Promise<Result<LedgerChange, ResettlementError>>
  rollback(request: { event: BetRollback, messageId: string, tournamentId: string }): Promise<Result<LedgerChange, BetScoreError>>
  settle(request: {
    calculated: Result<SettlementScore, BetScoreError>
    event: BetSettled
    intent: SettlementIntent
    tournamentId: string
  }): Promise<Result<LedgerChange, BetScoreError>>
}
