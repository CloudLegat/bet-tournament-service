export class GetLeaderboardQuery {
  public constructor(public readonly tournamentId: string, public readonly playerId: string | undefined) {}
}
