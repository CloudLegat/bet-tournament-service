import { beforeEach, describe, expect, it } from 'vitest'

import type { BetSettled } from '@/modules/tournament/application/dto/bet-event.dto'

import { FakeCurrencyRates } from '@/libs/fake/fake-currency-rates'
import { FakeScoreLedgerUnitOfWork } from '@/libs/fake/fake-score-ledger-unit-of-work'
import { FakeTournament } from '@/libs/fake/fake-tournament'
import { ApplyBetSettledCommand } from '@/modules/tournament/application/commands/apply-bet-settled.command'
import { ApplyBetSettledCommandHandler } from '@/modules/tournament/application/commands/handlers/apply-bet-settled-command.handler'
import { betSettledSchema } from '@/modules/tournament/application/dto/bet-event.dto'
import { PointsOverflowError } from '@/modules/tournament/application/errors/points-overflow.error'
import { UnknownCurrencyError } from '@/modules/tournament/application/errors/unknown-currency.error'
import { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'

function settled(overrides: Record<string, string> = {}): BetSettled {
  return betSettledSchema.parse({
    betId: 'bet-1', currency: 'BTC', playerId: 'player-1', settledAt: '2021-06-15T12:00:00Z', stake: '0.0001', winAmount: '0.00001234',
    ...overrides,
  })
}

describe('ApplyBetSettledCommandHandler', () => {
  let ledger: FakeScoreLedgerUnitOfWork
  let tournament: FakeTournament
  let handler: ApplyBetSettledCommandHandler

  beforeEach(() => {
    const rate = DecimalAmount.parse('50000.12345678')
    const usd = DecimalAmount.parse('1')
    if (rate === undefined || usd === undefined) throw new Error('Invalid fixture rate')
    ledger = new FakeScoreLedgerUnitOfWork()
    tournament = new FakeTournament()
    handler = new ApplyBetSettledCommandHandler(ledger, new FakeCurrencyRates(new Map([['BTC', rate], ['USD', usd]])), tournament)
  })

  it('scores an in-window win for the active tournament', async () => {
    const result = await handler.execute(new ApplyBetSettledCommand(settled()))

    expect(result.unwrap()).toEqual({ change: 'applied', late: false })
    expect(ledger.tournamentIds).toEqual(['weekly-cup'])
    expect(ledger.calculated[0]?.unwrap().score.points.micro).toBe(617_001n)
  })

  it('ignores an out-of-window bet before looking up its currency', async () => {
    const result = await handler.execute(new ApplyBetSettledCommand(settled({ currency: 'ZZZ', settledAt: '2021-07-01T00:00:00Z' })))

    expect(result.unwrap()).toEqual({ change: 'ignored', late: false })
    expect(ledger.calculated[0]?.unwrap()).toMatchObject({ rate: null, score: { status: 'ignored_out_of_window' } })
  })

  it('hands an unknown currency to the ledger so a stored duplicate can still be acknowledged', async () => {
    const result = await handler.execute(new ApplyBetSettledCommand(settled({ currency: 'ZZZ' })))

    expect(result.unwrapErr()).toBeInstanceOf(UnknownCurrencyError)
    expect(ledger.calculated[0]?.unwrapErr()).toBeInstanceOf(UnknownCurrencyError)
  })

  it('rejects a score beyond the bigint range', async () => {
    const result = await handler.execute(new ApplyBetSettledCommand(settled({ winAmount: '9999999999999999999999.12345678' })))

    expect(result.unwrapErr()).toBeInstanceOf(PointsOverflowError)
  })

  it('flags a score applied after the grace period', async () => {
    tournament.tournament.window.afterGrace = true

    expect((await handler.execute(new ApplyBetSettledCommand(settled({ currency: 'USD', winAmount: '1' })))).unwrap())
      .toEqual({ change: 'applied', late: true })
  })
})
