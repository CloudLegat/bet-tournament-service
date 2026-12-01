import { beforeEach, describe, expect, it } from 'vitest'

import { FakeQueueState, FakeStandingsSnapshot } from '@/libs/fake/fake-finalization'
import { FakeTournament } from '@/libs/fake/fake-tournament'
import { FinalizeTournamentCommand } from '@/modules/tournament/application/commands/finalize-tournament.command'
import { FinalizeTournamentCommandHandler } from '@/modules/tournament/application/commands/handlers/finalize-tournament-command.handler'
import { FinalizationQueueNotEmptyError } from '@/modules/tournament/application/errors/finalization-queue-not-empty.error'
import { TournamentGracePeriodError } from '@/modules/tournament/application/errors/tournament-grace-period.error'

describe('FinalizeTournamentCommandHandler', () => {
  let tournament: FakeTournament
  let queues: FakeQueueState
  let standings: FakeStandingsSnapshot
  let handler: FinalizeTournamentCommandHandler

  beforeEach(() => {
    tournament = new FakeTournament()
    tournament.tournament.window.afterGrace = true
    queues = new FakeQueueState()
    standings = new FakeStandingsSnapshot()
    handler = new FinalizeTournamentCommandHandler(tournament, queues, standings)
  })

  it('refuses to finalize before the grace period ends', async () => {
    tournament.tournament.window.afterGrace = false

    expect((await handler.execute(new FinalizeTournamentCommand('owner', 'note'))).unwrapErr()).toBeInstanceOf(TournamentGracePeriodError)
    expect(queues.checks).toBe(0)
  })

  it('refuses to freeze while a queue still holds events', async () => {
    queues.failure = new FinalizationQueueNotEmptyError('tournament.bet-events')

    expect((await handler.execute(new FinalizeTournamentCommand('owner', 'note'))).unwrapErr()).toBe(queues.failure)
    expect(standings.frozen).toEqual([])
  })

  it('freezes the active tournament, rechecks the queues under the lock', async () => {
    expect((await handler.execute(new FinalizeTournamentCommand('owner', 'approved'))).unwrap()).toBe(3)
    expect(standings.frozen).toEqual([{ by: 'owner', note: 'approved', tournamentId: 'weekly-cup' }])
    expect(queues.checks).toBe(2)
  })
})
