export class TournamentAlreadyFinalizedError extends Error {
  public constructor() {
    super('Tournament is already finalized')
    this.name = 'TournamentAlreadyFinalizedError'
  }
}
