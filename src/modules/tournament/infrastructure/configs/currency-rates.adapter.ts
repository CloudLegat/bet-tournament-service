import { Injectable } from '@nestjs/common'

import type { CurrencyRatesPort } from '@/modules/tournament/application/ports/currency-rates.port'
import type { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'

import { TournamentEnv } from './envs/tournament.env'

@Injectable()
export class CurrencyRatesAdapter implements CurrencyRatesPort {
  private readonly rates: Map<string, DecimalAmount>

  public constructor(env: TournamentEnv) {
    this.rates = new Map(Object.entries(env.TOURNAMENT_RATES))
  }

  public get(currency: string): DecimalAmount | undefined {
    return this.rates.get(currency)
  }

  public toRecord(): Record<string, string> {
    return Object.fromEntries([...this.rates].sort(([left], [right]) => left.localeCompare(right)).map(([code, rate]) => [code, rate.toString()]))
  }
}
