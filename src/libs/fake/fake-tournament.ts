import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { Timestamp } from '@/modules/tournament/domain/timestamp'
import { TournamentWindow } from '@/modules/tournament/domain/tournament-window'

class FakeTournamentWindow extends TournamentWindow {
  public afterGrace = false

  public override isAfterGrace(): boolean {
    return this.afterGrace
  }
}

export class FakeTournament implements TournamentPort {
  public readonly tournament = {
    id: 'weekly-cup',
    name: 'Weekly cup',
    window: new FakeTournamentWindow(
      Timestamp.fromDate(new Date('2021-06-01T00:00:00Z')),
      Timestamp.fromDate(new Date('2021-07-01T00:00:00Z')),
      86_400,
    ),
  }
}
