import { Err, Ok, type Result } from 'oxide.ts'

import type { BetScoreStatus } from './bet-score'
import type { DecimalAmount } from './decimal-amount'
import type { Timestamp } from './timestamp'

import { PayloadConflictError } from './errors/payload-conflict.error'
import { PlayerMismatchError } from './errors/player-mismatch.error'
import { PriorSettlementRequiredError } from './errors/prior-settlement-required.error'

export interface SettlementTerms {
  currency: string
  settledAt: Timestamp
  stake: DecimalAmount
  winAmount: DecimalAmount
}

export type SettlementIntent = 'reinstatement' | 'settlement'

type RedeliveryError = PayloadConflictError | PlayerMismatchError

interface LedgerState {
  lastRollbackAt: Timestamp | undefined
  playerId: string
  revision: number
  rollbackMessageIds: readonly string[]
  settlement: SettlementTerms | undefined
  status: BetScoreStatus
}

function sameSettlement(stored: SettlementTerms, incoming: SettlementTerms): boolean {
  return stored.currency === incoming.currency
    && stored.stake.scaled === incoming.stake.scaled
    && stored.winAmount.scaled === incoming.winAmount.scaled
    && stored.settledAt.equals(incoming.settledAt)
}

export class LedgerBet {
  public constructor(private readonly state: LedgerState) {}

  public static settlementAfterCalculationFailure<Failure>(failure: Failure, redelivery?: Result<'noop', RedeliveryError>): Result<'noop', Failure | RedeliveryError> {
    return redelivery ?? Err(failure)
  }

  public assertRedeliveryIsNoop(incoming: SettlementTerms & { playerId: string }, intent: SettlementIntent): Result<'noop', RedeliveryError> {
    const player: Result<void, RedeliveryError> = this.assertPlayer(incoming.playerId)

    return player.andThen<'noop'>(() => {
      const { revision, settlement, status } = this.state
      if (intent === 'reinstatement' && status === 'rolled_back') return Err(new PayloadConflictError(revision))
      if (settlement !== undefined && !sameSettlement(settlement, incoming)) return Err(new PayloadConflictError(revision))

      return Ok('noop')
    })
  }

  public rollbackOutcome({ messageId, playerId, rolledBackAt }: {
    messageId: string
    playerId: string
    rolledBackAt: Timestamp
  }): Result<'noop', RedeliveryError> {
    const player: Result<void, RedeliveryError> = this.assertPlayer(playerId)

    return player.andThen<'noop'>(() => {
      const { lastRollbackAt, revision, rollbackMessageIds, status } = this.state
      if (status !== 'settled' || rollbackMessageIds.includes(messageId)) return Ok('noop')
      if (lastRollbackAt !== undefined && rolledBackAt.isBefore(lastRollbackAt)) return Err(new PayloadConflictError(revision))

      return Ok('noop')
    })
  }

  public assertCanResettle({ intent, parkedRevision, playerId }: {
    intent: SettlementIntent
    parkedRevision: number | undefined
    playerId: string
  }): Result<'current' | 'stale', PlayerMismatchError | PriorSettlementRequiredError> {
    if (this.state.settlement === undefined && intent !== 'reinstatement') return Err(new PriorSettlementRequiredError())

    return this.assertPlayer(playerId).map(() => parkedRevision === this.state.revision ? 'current' : 'stale')
  }

  private assertPlayer(playerId: string): Result<void, PlayerMismatchError> {
    const storedPlayerId = this.state.playerId

    return playerId === storedPlayerId ? Ok(undefined) : Err(new PlayerMismatchError(playerId, storedPlayerId))
  }
}
