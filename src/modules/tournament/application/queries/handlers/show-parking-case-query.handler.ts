import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'

import type { ParkingQueuePort } from '@/modules/tournament/application/ports/parking-queue.port'
import type { ScoreLedgerUnitOfWorkPort } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import type { ParkingCaseDetail } from '@/modules/tournament/application/queries/show-parking-case.query'

import { ParkingCaseNotFoundError } from '@/modules/tournament/application/errors/parking-case-not-found.error'
import { PARKING_QUEUE_PORT } from '@/modules/tournament/application/ports/parking-queue.port'
import { SCORE_LEDGER_UNIT_OF_WORK_PORT } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import { ShowParkingCaseQuery } from '@/modules/tournament/application/queries/show-parking-case.query'

@QueryHandler(ShowParkingCaseQuery)
export class ShowParkingCaseQueryHandler implements IQueryHandler<ShowParkingCaseQuery, ParkingCaseDetail> {
  public constructor(
    @Inject(PARKING_QUEUE_PORT) private readonly parking: ParkingQueuePort,
    @Inject(SCORE_LEDGER_UNIT_OF_WORK_PORT) private readonly ledger: ScoreLedgerUnitOfWorkPort,
  ) {}

  public async execute({ caseKey }: ShowParkingCaseQuery): Promise<ParkingCaseDetail> {
    const event = await this.parking.find(caseKey)
    if (event === undefined) throw new ParkingCaseNotFoundError(caseKey)
    const { betId, tournamentId } = event
    const currentRevision = betId === undefined ? null : await this.ledger.currentRevision({ betId, tournamentId })

    return { ...event, currentRevision }
  }
}
