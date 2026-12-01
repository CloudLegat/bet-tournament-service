import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'
import { type Result } from 'oxide.ts'

import type { LeaderboardSnapshot } from '@/modules/tournament/application/dto/leaderboard.dto'
import type { LeaderboardError, LeaderboardReadPort } from '@/modules/tournament/application/ports/leaderboard-read.port'

import { LEADERBOARD_READ_PORT } from '@/modules/tournament/application/ports/leaderboard-read.port'
import { GetLeaderboardQuery } from '@/modules/tournament/application/queries/get-leaderboard.query'

@QueryHandler(GetLeaderboardQuery)
export class GetLeaderboardQueryHandler implements IQueryHandler<GetLeaderboardQuery, Result<LeaderboardSnapshot, LeaderboardError>> {
  public constructor(@Inject(LEADERBOARD_READ_PORT) private readonly leaderboard: LeaderboardReadPort) {}

  public async execute({ playerId, tournamentId }: GetLeaderboardQuery): Promise<Result<LeaderboardSnapshot, LeaderboardError>> {
    return this.leaderboard.get({ playerId, tournamentId })
  }
}
