import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { Err, Ok, type Result } from 'oxide.ts'

import type { ParkingDecisionsPort } from '@/modules/tournament/application/ports/parking-decisions.port'
import type { ParkingQueuePort } from '@/modules/tournament/application/ports/parking-queue.port'

import { DiscardParkedCaseCommand } from '@/modules/tournament/application/commands/discard-parked-case.command'
import { ParkingCaseNotFoundError } from '@/modules/tournament/application/errors/parking-case-not-found.error'
import { PARKING_DECISIONS_PORT } from '@/modules/tournament/application/ports/parking-decisions.port'
import { PARKING_QUEUE_PORT } from '@/modules/tournament/application/ports/parking-queue.port'

@CommandHandler(DiscardParkedCaseCommand)
export class DiscardParkedCaseCommandHandler implements ICommandHandler<DiscardParkedCaseCommand, Result<number, ParkingCaseNotFoundError>> {
  public constructor(
    @Inject(PARKING_QUEUE_PORT) private readonly parking: ParkingQueuePort,
    @Inject(PARKING_DECISIONS_PORT) private readonly decisions: ParkingDecisionsPort,
  ) {}

  public async execute({ caseKey, note }: DiscardParkedCaseCommand): Promise<Result<number, ParkingCaseNotFoundError>> {
    const removed = await this.parking.process<never>({ caseKey }, async (event) => {
      await this.decisions.recordDiscard({
        betId: event.betId,
        caseKey,
        messageId: event.messageId,
        note,
        reason: event.reason,
        tournamentId: event.tournamentId,
      })

      return Ok('remove' as const)
    })
    const count = removed.unwrap()

    return count === 0 ? Err(new ParkingCaseNotFoundError(caseKey)) : Ok(count)
  }
}
