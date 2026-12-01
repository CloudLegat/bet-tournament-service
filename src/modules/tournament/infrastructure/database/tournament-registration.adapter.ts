import { Inject, Injectable } from '@nestjs/common'
import { Err, Ok, type Result } from 'oxide.ts'
import { DataSource, type EntityManager } from 'typeorm'

import type { TournamentRegistrationPort } from '@/modules/tournament/application/ports/tournament-registration.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { TournamentBindingMismatchError } from '@/modules/tournament/application/errors/tournament-binding-mismatch.error'
import { TournamentBindingMissingError } from '@/modules/tournament/application/errors/tournament-binding-missing.error'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { CurrencyRatesAdapter } from '@/modules/tournament/infrastructure/configs/currency-rates.adapter'
import { DatabaseModule } from '@/platform/database/database.module'

@Injectable()
export class TournamentRegistrationAdapter implements TournamentRegistrationPort {
  public constructor(
    @DatabaseModule.InjectDataSource() private readonly database: DataSource,
    @Inject(TOURNAMENT_PORT) private readonly config: TournamentPort,
    private readonly rates: CurrencyRatesAdapter,
  ) {}

  public async verify(): Promise<void> {
    const { id } = this.config.tournament
    const registered = await this.matches(this.database.manager)
    if (registered === undefined) throw new TournamentBindingMissingError(id)
    if (!registered) throw new TournamentBindingMismatchError(id)
  }

  public async register(): Promise<Result<string, TournamentBindingMismatchError>> {
    return this.database.transaction('READ COMMITTED', async (manager) => {
      await manager.query(`
        INSERT INTO main.tournaments (id, name, starts_at, ends_at, grace_seconds, rates, status)
        VALUES ($1, $2, $3, $4, $5, $6, 'active')
        ON CONFLICT (id) DO UPDATE SET rates = EXCLUDED.rates, updated_at = now()
        WHERE tournaments.status = 'active'
          AND (tournaments.name, tournaments.starts_at, tournaments.ends_at, tournaments.grace_seconds)
            = (EXCLUDED.name, EXCLUDED.starts_at, EXCLUDED.ends_at, EXCLUDED.grace_seconds)
          AND tournaments.rates <@ EXCLUDED.rates AND tournaments.rates <> EXCLUDED.rates
      `, this.parameters)
      const { id } = this.config.tournament

      return await this.matches(manager) === true ? Ok(id) : Err(new TournamentBindingMismatchError(id))
    })
  }

  private get parameters(): (string | number)[] {
    const { id, name, window } = this.config.tournament

    return [id, name, window.startsAt.toISOString(), window.endsAt.toISOString(), window.graceSeconds, JSON.stringify(this.rates.toRecord())]
  }

  private async matches(manager: EntityManager): Promise<boolean | undefined> {
    const [registered] = await manager.query<{ matches: boolean }[]>(`
      SELECT (name, starts_at, ends_at, grace_seconds, rates) = ($2::varchar, $3::timestamptz, $4::timestamptz, $5::int, $6::jsonb) AS matches
      FROM main.tournaments WHERE id = $1
    `, this.parameters)

    return registered?.matches
  }
}
