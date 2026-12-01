export class PriorSettlementRequiredError extends Error {
  public constructor() {
    super('Resettlement requires a previous settlement or an explicit reinstatement of a rollback tombstone')
    this.name = 'PriorSettlementRequiredError'
  }
}
