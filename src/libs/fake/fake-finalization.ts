import { Err, Ok, type Result } from 'oxide.ts'

import type { QueueStateError, QueueStatePort } from '@/modules/tournament/application/ports/queue-state.port'
import type { FreezeError, StandingsSnapshotPort } from '@/modules/tournament/application/ports/standings-snapshot.port'

export class FakeQueueState implements QueueStatePort {
  public checks = 0
  public failure: QueueStateError | undefined

  public async requireDrained(): Promise<Result<void, QueueStateError>> {
    this.checks++

    return Promise.resolve(this.failure === undefined ? Ok(undefined) : Err(this.failure))
  }

  public async waitForStatisticsRefresh(): Promise<void> {
    return Promise.resolve()
  }
}

export class FakeStandingsSnapshot implements StandingsSnapshotPort {
  public frozen: { by: string, note: string, tournamentId: string }[] = []

  public async freeze({ by, guard, note, tournamentId }: Parameters<StandingsSnapshotPort['freeze']>[0]): Promise<Result<number, FreezeError>> {
    const drained = await guard()
    if (drained.isErr()) return Err(drained.unwrapErr())
    this.frozen.push({ by, note, tournamentId })

    return Ok(3)
  }
}
