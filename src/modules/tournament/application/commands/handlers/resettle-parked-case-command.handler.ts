import { Inject } from '@nestjs/common'
import { CommandBus, CommandHandler, type ICommandHandler } from '@nestjs/cqrs'
import { Err, Ok, type Result } from 'oxide.ts'

import type { ParkedEvent, ParkingDisposition, ParkingQueuePort } from '@/modules/tournament/application/ports/parking-queue.port'
import type { LedgerResult, ResettlementError } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'

import { ApplyBetSettledCommand } from '@/modules/tournament/application/commands/apply-bet-settled.command'
import { ResettleParkedCaseCommand } from '@/modules/tournament/application/commands/resettle-parked-case.command'
import { betSettledSchema } from '@/modules/tournament/application/dto/bet-event.dto'
import { ParkingCaseNotFoundError } from '@/modules/tournament/application/errors/parking-case-not-found.error'
import { ResettlementEventTypeError } from '@/modules/tournament/application/errors/resettlement-event-type.error'
import { ResettlementReasonError } from '@/modules/tournament/application/errors/resettlement-reason.error'
import { PARKING_QUEUE_PORT } from '@/modules/tournament/application/ports/parking-queue.port'

export type ResettleParkedCaseError = ParkingCaseNotFoundError | ResettlementError | ResettlementEventTypeError | ResettlementReasonError

@CommandHandler(ResettleParkedCaseCommand)
export class ResettleParkedCaseCommandHandler implements ICommandHandler<ResettleParkedCaseCommand, Result<number, ResettleParkedCaseError>> {
  public constructor(
    @Inject(PARKING_QUEUE_PORT) private readonly parking: ParkingQueuePort,
    private readonly commandBus: CommandBus,
  ) {}

  public async execute(command: ResettleParkedCaseCommand): Promise<Result<number, ResettleParkedCaseError>> {
    const resettled = await this.parking.process({ caseKey: command.caseKey }, async (event) => this.resettle(event, command))
    if (resettled.isErr()) return resettled

    return resettled.unwrap() === 0 ? Err(new ParkingCaseNotFoundError(command.caseKey)) : resettled
  }

  private async resettle(event: ParkedEvent, { by, caseKey, note }: ResettleParkedCaseCommand): Promise<Result<ParkingDisposition, ResettleParkedCaseError>> {
    if (event.reason !== 'payload_conflict') return Err(new ResettlementReasonError())
    const settlement = betSettledSchema.safeParse(event.payload)
    if (event.type !== 'bet.settled' || !settlement.success) return Err(new ResettlementEventTypeError())
    const intent = event.requestReinstatement ? 'reinstatement' : 'settlement'
    const result = await this.commandBus.execute<ApplyBetSettledCommand, Result<LedgerResult, ResettlementError>>(
      new ApplyBetSettledCommand(settlement.data, intent, { by, caseKey, messageId: event.messageId, note, parkedRevision: event.parkedRevision }),
    )

    return result.isErr() ? Err(result.unwrapErr()) : Ok('remove')
  }
}
