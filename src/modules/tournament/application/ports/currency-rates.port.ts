import type { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'

export const CURRENCY_RATES_PORT = Symbol('CURRENCY_RATES_PORT')

export interface CurrencyRatesPort {
  get(currency: string): DecimalAmount | undefined
}
