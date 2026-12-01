export class ResettlementEventTypeError extends Error {
  public constructor() {
    super('Resettlement requires a bet.settled message')
    this.name = 'ResettlementEventTypeError'
  }
}
