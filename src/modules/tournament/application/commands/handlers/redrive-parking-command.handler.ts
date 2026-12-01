import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { Err, Ok, type Result } from 'oxide.ts'

import type { ParkingQueuePort } from '@/modules/tournament/application/ports/parking-queue.port'

import { RedriveParkingCommand } from '@/modules/tournament/application/commands/redrive-parking.command'
import { ParkingReasonNotRedrivableError } from '@/modules/tournament/application/errors/parking-reason-not-redrivable.error'
import { PARKING_QUEUE_PORT, redriveReason } from '@/modules/tournament/application/ports/parking-queue.port'

@CommandHandler(RedriveParkingCommand)
export class RedriveParkingCommandHandler implements ICommandHandler<RedriveParkingCommand, Result<number, ParkingReasonNotRedrivableError>> {
  public constructor(@Inject(PARKING_QUEUE_PORT) private readonly parking: ParkingQueuePort) {}

  public async execute({ selector }: RedriveParkingCommand): Promise<Result<number, ParkingReasonNotRedrivableError>> {
    return this.parking.process(selector, async (event) => Promise.resolve(
      redriveReason.safeParse(event.reason).success ? Ok('republish' as const) : Err(new ParkingReasonNotRedrivableError(event.reason)),
    ))
  }
}
