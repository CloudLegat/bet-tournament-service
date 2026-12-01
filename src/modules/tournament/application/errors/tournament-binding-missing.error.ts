export class TournamentBindingMissingError extends Error {
  public constructor(public readonly tournamentId: string) {
    super(`Tournament ${tournamentId} is not registered. Run tournament:register with the intended configuration`)
    this.name = 'TournamentBindingMissingError'
  }
}
