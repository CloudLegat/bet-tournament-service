import { CommandBus } from '@nestjs/cqrs'
import { Err, Ok } from 'oxide.ts'
import { describe, expect, it, vi } from 'vitest'

import type { ParkingDecisionsPort } from '@/modules/tournament/application/ports/parking-decisions.port'
import type { ParkedEvent } from '@/modules/tournament/application/ports/parking-queue.port'

import { FakeParkingQueue } from '@/libs/fake/fake-parking-queue'
import { DiscardParkedCaseCommand } from '@/modules/tournament/application/commands/discard-parked-case.command'
import { DiscardParkedCaseCommandHandler } from '@/modules/tournament/application/commands/handlers/discard-parked-case-command.handler'
import { RedriveParkingCommandHandler } from '@/modules/tournament/application/commands/handlers/redrive-parking-command.handler'
import { ResettleParkedCaseCommandHandler } from '@/modules/tournament/application/commands/handlers/resettle-parked-case-command.handler'
import { RedriveParkingCommand } from '@/modules/tournament/application/commands/redrive-parking.command'
import { ResettleParkedCaseCommand } from '@/modules/tournament/application/commands/resettle-parked-case.command'
import { ParkingCaseNotFoundError } from '@/modules/tournament/application/errors/parking-case-not-found.error'
import { ParkingReasonNotRedrivableError } from '@/modules/tournament/application/errors/parking-reason-not-redrivable.error'
import { PayloadConflictError } from '@/modules/tournament/application/errors/payload-conflict.error'
import { ResettlementEventTypeError } from '@/modules/tournament/application/errors/resettlement-event-type.error'
import { ResettlementReasonError } from '@/modules/tournament/application/errors/resettlement-reason.error'

const settlement = { betId: 'bet-1', currency: 'USD', playerId: 'player-1', settledAt: '2021-06-15T12:00:00Z', stake: '1', winAmount: '2' }

function parked(overrides: Partial<ParkedEvent> = {}): ParkedEvent {
  return {
    betId: 'bet-1', caseKey: 'case-1', diagnostic: undefined, messageId: 'bet.settled:bet-1', parkedRevision: 1, payload: settlement,
    reason: 'payload_conflict', requestReinstatement: false, tournamentId: 'weekly-cup', type: 'bet.settled', ...overrides,
  }
}

function commandBus(result: unknown): { bus: CommandBus, execute: ReturnType<typeof vi.fn> } {
  const execute = vi.fn().mockResolvedValue(result)

  return { bus: Object.assign(Object.create(CommandBus.prototype) as CommandBus, { execute }), execute }
}

describe('ResettleParkedCaseCommandHandler', () => {
  it('applies the parked settlement as an audited correction and removes the case', async () => {
    const queue = new FakeParkingQueue([parked()])
    const { bus, execute } = commandBus(Ok({ change: 'applied', late: false }))
    const result = await new ResettleParkedCaseCommandHandler(queue, bus).execute(new ResettleParkedCaseCommand('case-1', 'operator', 'confirmed'))

    expect(result.unwrap()).toBe(1)
    expect(queue.removed).toEqual(['case-1'])
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({
      correction: { by: 'operator', caseKey: 'case-1', messageId: 'bet.settled:bet-1', note: 'confirmed', parkedRevision: 1 },
    }))
  })

  it.each([
    [parked({ reason: 'unknown_currency' }), ResettlementReasonError],
    [parked({ type: 'bet.rollback' }), ResettlementEventTypeError],
    [parked({ payload: { betId: 'bet-1' } }), ResettlementEventTypeError],
  ])('keeps a case that is not a settlement conflict', async (event, error) => {
    const queue = new FakeParkingQueue([event])
    const result = await new ResettleParkedCaseCommandHandler(queue, commandBus(Ok({})).bus).execute(new ResettleParkedCaseCommand('case-1', 'operator', 'note'))

    expect(result.unwrapErr()).toBeInstanceOf(error)
    expect(queue.removed).toEqual([])
  })

  it('keeps the case when the ledger rejects the correction', async () => {
    const queue = new FakeParkingQueue([parked()])
    const result = await new ResettleParkedCaseCommandHandler(queue, commandBus(Err(new PayloadConflictError())).bus)
      .execute(new ResettleParkedCaseCommand('case-1', 'operator', 'note'))

    expect(result.unwrapErr()).toBeInstanceOf(PayloadConflictError)
    expect(queue.removed).toEqual([])
  })

  it('reports an unknown case', async () => {
    const result = await new ResettleParkedCaseCommandHandler(new FakeParkingQueue([]), commandBus(Ok({})).bus)
      .execute(new ResettleParkedCaseCommand('missing', 'operator', 'note'))

    expect(result.unwrapErr()).toBeInstanceOf(ParkingCaseNotFoundError)
  })
})

describe('RedriveParkingCommandHandler', () => {
  it('republishes redrivable reasons', async () => {
    const queue = new FakeParkingQueue([parked({ caseKey: 'currency', reason: 'unknown_currency' })])

    expect((await new RedriveParkingCommandHandler(queue).execute(new RedriveParkingCommand({ caseKey: 'currency' }))).unwrap()).toBe(1)
    expect(queue.republished).toEqual(['currency'])
  })

  it('refuses to redrive a case that needs an operator decision', async () => {
    const queue = new FakeParkingQueue([parked()])

    expect((await new RedriveParkingCommandHandler(queue).execute(new RedriveParkingCommand({ caseKey: 'case-1' }))).unwrapErr())
      .toBeInstanceOf(ParkingReasonNotRedrivableError)
    expect(queue.republished).toEqual([])
  })
})

describe('DiscardParkedCaseCommandHandler', () => {
  it('audits the discard for the active tournament before removing the case', async () => {
    const queue = new FakeParkingQueue([parked({ reason: 'player_mismatch' })])
    const recordDiscard = vi.fn().mockResolvedValue(undefined)
    const decisions: ParkingDecisionsPort = { recordDiscard }
    const result = await new DiscardParkedCaseCommandHandler(queue, decisions).execute(new DiscardParkedCaseCommand('case-1', 'duplicate'))

    expect(result.unwrap()).toBe(1)
    expect(recordDiscard).toHaveBeenCalledWith({
      betId: 'bet-1', caseKey: 'case-1', messageId: 'bet.settled:bet-1', note: 'duplicate', reason: 'player_mismatch', tournamentId: 'weekly-cup',
    })
    expect(queue.removed).toEqual(['case-1'])
  })

  it('reports an unknown case', async () => {
    const decisions: ParkingDecisionsPort = { recordDiscard: vi.fn() }
    const result = await new DiscardParkedCaseCommandHandler(new FakeParkingQueue([]), decisions)
      .execute(new DiscardParkedCaseCommand('missing', 'note'))

    expect(result.unwrapErr()).toBeInstanceOf(ParkingCaseNotFoundError)
  })
})
