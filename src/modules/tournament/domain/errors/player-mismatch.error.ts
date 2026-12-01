export class PlayerMismatchError extends Error {
  public constructor(public readonly incomingPlayerId: string, public readonly storedPlayerId: string) {
    super(`Player ID mismatch: incoming=${incomingPlayerId}, stored=${storedPlayerId}`)
    this.name = 'PlayerMismatchError'
  }
}
