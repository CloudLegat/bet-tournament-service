import type { CurrencyRatesPort } from '@/modules/tournament/application/ports/currency-rates.port'
import type { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'

export class FakeCurrencyRates implements CurrencyRatesPort {
  public constructor(private readonly rates: ReadonlyMap<string, DecimalAmount>) {}

  public get(currency: string): DecimalAmount | undefined {
    return this.rates.get(currency)
  }
}
