export class TournamentNotFoundError extends Error {
  public constructor(public readonly tournamentId: string) {
    super(`Tournament ${tournamentId} was not found`)
    this.name = 'TournamentNotFoundError'
  }
}
