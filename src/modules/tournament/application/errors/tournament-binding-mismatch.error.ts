export class TournamentBindingMismatchError extends Error {
  public constructor(public readonly tournamentId: string) {
    super(`Stored tournament ${tournamentId} has a different name, window, grace period, or rates than the configuration`)
    this.name = 'TournamentBindingMismatchError'
  }
}
