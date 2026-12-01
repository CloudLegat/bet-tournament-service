export class PayloadConflictError extends Error {
  public constructor(public readonly ledgerRevision?: number) {
    super('Bet ID has a different result or requires manual reinstatement')
    this.name = 'PayloadConflictError'
  }
}
