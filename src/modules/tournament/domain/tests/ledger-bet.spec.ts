import { describe, expect, it } from 'vitest'

import { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'
import { PayloadConflictError } from '@/modules/tournament/domain/errors/payload-conflict.error'
import { PlayerMismatchError } from '@/modules/tournament/domain/errors/player-mismatch.error'
import { LedgerBet } from '@/modules/tournament/domain/ledger-bet'
import { Timestamp } from '@/modules/tournament/domain/timestamp'

const stake = DecimalAmount.parse('1')
const winAmount = DecimalAmount.parse('2')
if (stake === undefined || winAmount === undefined) throw new Error('Invalid test settlement')

const settlement = { currency: 'USD', settledAt: new Timestamp(1_627_769_600_000_001n), stake, winAmount }
const player = { playerId: 'player-1' }
const incoming = { ...settlement, ...player }
const open = { lastRollbackAt: undefined, rollbackMessageIds: [] }
const canceled = { lastRollbackAt: new Timestamp(1_627_769_600_000_002n), rollbackMessageIds: ['rollback-1'] }
const settled = new LedgerBet({ ...open, ...player, revision: 3, settlement, status: 'settled' })
const tombstone = new LedgerBet({ ...canceled, ...player, revision: 1, settlement: undefined, status: 'rolled_back' })
const rolledBack = new LedgerBet({ ...canceled, ...player, revision: 2, settlement, status: 'rolled_back' })

describe('LedgerBet', () => {
  it('treats a matching redelivery as a no-op', () => {
    expect(settled.assertRedeliveryIsNoop(incoming, 'settlement').unwrap()).toBe('noop')
  })

  it('rejects a redelivery with a different result', () => {
    expect(settled.assertRedeliveryIsNoop({ ...incoming, winAmount: stake }, 'settlement').unwrapErr())
      .toBeInstanceOf(PayloadConflictError)
  })

  it('rejects a redelivery for another player before comparing results', () => {
    expect(tombstone.assertRedeliveryIsNoop({ ...incoming, playerId: 'player-2' }, 'settlement').unwrapErr())
      .toBeInstanceOf(PlayerMismatchError)
  })

  it('lets a tombstone block a late settlement but parks an explicit reinstatement', () => {
    expect(tombstone.assertRedeliveryIsNoop(incoming, 'settlement').unwrap()).toBe('noop')
    expect(tombstone.assertRedeliveryIsNoop(incoming, 'reinstatement').unwrapErr()).toBeInstanceOf(PayloadConflictError)
    expect(rolledBack.assertRedeliveryIsNoop(incoming, 'reinstatement').unwrapErr()).toBeInstanceOf(PayloadConflictError)
  })
})
