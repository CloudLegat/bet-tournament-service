export class UnknownCurrencyError extends Error {
  public constructor() {
    super('Currency has no configured USD rate')
    this.name = 'UnknownCurrencyError'
  }
}
