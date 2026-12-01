import type { Result } from 'oxide.ts'

import type { TournamentAlreadyFinalizedError } from '@/modules/tournament/application/errors/tournament-already-finalized.error'
import type { QueueStateError } from '@/modules/tournament/application/ports/queue-state.port'

export const STANDINGS_SNAPSHOT_PORT = Symbol('STANDINGS_SNAPSHOT_PORT')

export type FreezeError = QueueStateError | TournamentAlreadyFinalizedError

export interface StandingsSnapshotPort {
  freeze(request: {
    by: string
    guard: () => Promise<Result<void, QueueStateError>>
    note: string
    tournamentId: string
  }): Promise<Result<number, FreezeError>>
}
