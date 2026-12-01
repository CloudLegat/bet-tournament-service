export class FinalizationConsumerInactiveError extends Error {
  public constructor() {
    super('Finalization requires an active consumer')
    this.name = 'FinalizationConsumerInactiveError'
  }
}
