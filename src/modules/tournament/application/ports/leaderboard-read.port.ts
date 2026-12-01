import type { Result } from 'oxide.ts'

import type { LeaderboardSnapshot } from '@/modules/tournament/application/dto/leaderboard.dto'
import type { LeaderboardUnavailableError } from '@/modules/tournament/application/errors/leaderboard-unavailable.error'
import type { TournamentNotFoundError } from '@/modules/tournament/application/errors/tournament-not-found.error'

export const LEADERBOARD_READ_PORT = Symbol('LEADERBOARD_READ_PORT')

export type LeaderboardError = LeaderboardUnavailableError | TournamentNotFoundError

export interface LeaderboardReadPort {
  get(request: { playerId: string | undefined, tournamentId: string }): Promise<Result<LeaderboardSnapshot, LeaderboardError>>
}
