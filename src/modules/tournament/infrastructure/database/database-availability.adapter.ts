import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'

import type { DatabaseAvailabilityPort } from '@/modules/tournament/application/ports/database-availability.port'

import { DatabaseModule } from '@/platform/database/database.module'

@Injectable()
export class DatabaseAvailabilityAdapter implements DatabaseAvailabilityPort {
  public constructor(@DatabaseModule.InjectDataSource() private readonly dataSource: DataSource) {}

  public async isAvailable(): Promise<boolean> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const [server] = await manager.query<{ writable: boolean }[]>('SELECT NOT pg_is_in_recovery() AS writable')
        const [session] = await manager.query<{ transaction_read_only: string }[]>('SHOW transaction_read_only')

        return server?.writable === true && session?.transaction_read_only === 'off'
      })
    } catch {
      return false
    }
  }
}
