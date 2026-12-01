export class ResettlementReasonError extends Error {
  public constructor() {
    super('Resettlement requires a settlement conflict')
    this.name = 'ResettlementReasonError'
  }
}
