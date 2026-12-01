import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'

import type { ParkingDecisionsPort } from '@/modules/tournament/application/ports/parking-decisions.port'

import { DatabaseModule } from '@/platform/database/database.module'

@Injectable()
export class ParkingDecisionsAdapter implements ParkingDecisionsPort {
  public constructor(@DatabaseModule.InjectDataSource() private readonly dataSource: DataSource) {}

  public async recordDiscard({ betId, caseKey, messageId, note, reason, tournamentId }: Parameters<ParkingDecisionsPort['recordDiscard']>[0]): Promise<void> {
    await this.dataSource.query(`
      INSERT INTO main.parking_decisions (tournament_id, bet_id, case_key, message_id, reason, action, note)
      VALUES ($1, $2, $3, $4, $5, 'discard', $6)
      ON CONFLICT (tournament_id, case_key) DO NOTHING
    `, [tournamentId, betId ?? null, caseKey, messageId ?? null, reason, note])
  }
}
