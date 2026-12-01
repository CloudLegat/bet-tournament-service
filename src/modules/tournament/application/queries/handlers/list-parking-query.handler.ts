import { Inject } from '@nestjs/common'
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs'

import type { ParkingQueuePort, ParkingSummary } from '@/modules/tournament/application/ports/parking-queue.port'

import { PARKING_QUEUE_PORT } from '@/modules/tournament/application/ports/parking-queue.port'
import { ListParkingQuery } from '@/modules/tournament/application/queries/list-parking.query'

@QueryHandler(ListParkingQuery)
export class ListParkingQueryHandler implements IQueryHandler<ListParkingQuery, Record<string, ParkingSummary>> {
  public constructor(@Inject(PARKING_QUEUE_PORT) private readonly parking: ParkingQueuePort) {}

  public async execute({ sampleSize }: ListParkingQuery): Promise<Record<string, ParkingSummary>> {
    return this.parking.summarize(sampleSize)
  }
}
