import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { Err, type Result } from 'oxide.ts'

import type { QueueStatePort } from '@/modules/tournament/application/ports/queue-state.port'
import type { FreezeError, StandingsSnapshotPort } from '@/modules/tournament/application/ports/standings-snapshot.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { FinalizeTournamentCommand } from '@/modules/tournament/application/commands/finalize-tournament.command'
import { TournamentGracePeriodError } from '@/modules/tournament/application/errors/tournament-grace-period.error'
import { QUEUE_STATE_PORT } from '@/modules/tournament/application/ports/queue-state.port'
import { STANDINGS_SNAPSHOT_PORT } from '@/modules/tournament/application/ports/standings-snapshot.port'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { Timestamp } from '@/modules/tournament/domain/timestamp'

export type FinalizeTournamentError = FreezeError | TournamentGracePeriodError

@CommandHandler(FinalizeTournamentCommand)
export class FinalizeTournamentCommandHandler implements ICommandHandler<FinalizeTournamentCommand, Result<number, FinalizeTournamentError>> {
  public constructor(
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
    @Inject(QUEUE_STATE_PORT) private readonly queues: QueueStatePort,
    @Inject(STANDINGS_SNAPSHOT_PORT) private readonly standings: StandingsSnapshotPort,
  ) {}

  public async execute({ by, note }: FinalizeTournamentCommand): Promise<Result<number, FinalizeTournamentError>> {
    if (!this.tournament.tournament.window.isAfterGrace(Timestamp.fromDate(new Date()))) return Err(new TournamentGracePeriodError())
    const drained = await this.queues.requireDrained()
    if (drained.isErr()) return Err(drained.unwrapErr())
    await this.queues.waitForStatisticsRefresh()

    return this.standings.freeze({
      by, guard: async () => this.queues.requireDrained(), note, tournamentId: this.tournament.tournament.id,
    })
  }
}
