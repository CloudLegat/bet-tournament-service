export class TournamentGracePeriodError extends Error {
  public constructor() {
    super('Tournament grace period has not ended')
    this.name = 'TournamentGracePeriodError'
  }
}
