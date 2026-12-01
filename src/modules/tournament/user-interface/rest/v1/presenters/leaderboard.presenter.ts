import { Injectable } from '@nestjs/common'

import type { LeaderboardPlayer, LeaderboardSnapshot } from '@/modules/tournament/application/dto/leaderboard.dto'

import {
  LeaderboardEntryDto,
  LeaderboardPlayerDto,
  LeaderboardResponseDto,
  LeaderboardTournamentDto,
} from '../dto/leaderboard-response.dto'

const player = ({ playerId, points, position }: LeaderboardPlayer): LeaderboardPlayerDto =>
  Object.assign(new LeaderboardPlayerDto(), { player_id: playerId, points, position })

@Injectable()
export class LeaderboardPresenter {
  public present({ generatedAt, me, top, tournament }: LeaderboardSnapshot): LeaderboardResponseDto {
    return Object.assign(new LeaderboardResponseDto(), {
      generated_at: generatedAt,
      ...(me === undefined ? {} : { me: player(me) }),
      top: top.map(({ playerId, points, position }) => Object.assign(new LeaderboardEntryDto(), { player_id: playerId, points, position })),
      tournament: Object.assign(new LeaderboardTournamentDto(), {
        ends_at: tournament.endsAt,
        id: tournament.id,
        name: tournament.name,
        starts_at: tournament.startsAt,
        status: tournament.status,
      }),
    })
  }
}
