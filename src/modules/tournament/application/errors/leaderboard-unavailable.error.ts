export class LeaderboardUnavailableError extends Error {
  public constructor(cause: unknown) {
    super('PostgreSQL is unavailable.', { cause })
    this.name = 'LeaderboardUnavailableError'
  }
}
