import { Injectable } from '@nestjs/common'

import type { Tournament, TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { TournamentWindow } from '@/modules/tournament/domain/tournament-window'

import { TournamentEnv } from './envs/tournament.env'

@Injectable()
export class TournamentAdapter implements TournamentPort {
  public readonly tournament: Tournament

  public constructor(env: TournamentEnv) {
    this.tournament = {
      id: env.TOURNAMENT_ID,
      name: env.TOURNAMENT_NAME,
      window: new TournamentWindow(env.TOURNAMENT_STARTS_AT, env.TOURNAMENT_ENDS_AT, env.TOURNAMENT_GRACE_SECONDS),
    }
  }
}
