import type { Result } from 'oxide.ts'

import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { Command, Console } from 'nestjs-console'
import { PinoLogger } from 'nestjs-pino'
import { z } from 'zod'

import type { ResettleParkedCaseError } from '@/modules/tournament/application/commands/handlers/resettle-parked-case-command.handler'
import type { ParkingCaseNotFoundError } from '@/modules/tournament/application/errors/parking-case-not-found.error'
import type { ParkingReasonNotRedrivableError } from '@/modules/tournament/application/errors/parking-reason-not-redrivable.error'
import type { ParkingSummary } from '@/modules/tournament/application/ports/parking-queue.port'
import type { ParkingCaseDetail } from '@/modules/tournament/application/queries/show-parking-case.query'

import { DiscardParkedCaseCommand } from '@/modules/tournament/application/commands/discard-parked-case.command'
import { RedriveParkingCommand } from '@/modules/tournament/application/commands/redrive-parking.command'
import { ResettleParkedCaseCommand } from '@/modules/tournament/application/commands/resettle-parked-case.command'
import { parkingCaseKey, redriveReason } from '@/modules/tournament/application/ports/parking-queue.port'
import { ListParkingQuery } from '@/modules/tournament/application/queries/list-parking.query'
import { ShowParkingCaseQuery } from '@/modules/tournament/application/queries/show-parking-case.query'
import { createCliResultLogger } from '@/platform/logging/cli-result-logger'

const limit = z.coerce.number().int().min(1).max(10_000).default(10)
const caseOptions = z.strictObject({ caseId: parkingCaseKey })
const redriveOptions = z.union([caseOptions, z.strictObject({ limit, reason: redriveReason })])
const discardOptions = z.object({ caseId: parkingCaseKey, note: z.string().trim().min(1).max(2000) })
const correctionOptions = discardOptions.extend({ by: z.string().trim().min(1).max(128) })
const caseFlag = { flags: '--case-id <key>', required: true }
const noteFlag = { flags: '--note <text>', required: true }

@Console()
export class ParkingCommand {
  private readonly logger: ReturnType<typeof createCliResultLogger>

  public constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    logger: PinoLogger,
  ) {
    this.logger = createCliResultLogger(logger, ParkingCommand.name)
  }

  @Command({
    command: 'parking:list',
    description: 'Summarize waiting parking messages by reason',
    options: [{ flags: '--samples <n>', required: false }],
  })
  public async list(options: unknown): Promise<void> {
    const { samples } = z.object({ samples: z.coerce.number().int().min(0).max(100).default(5) }).parse(options)
    const reasons = await this.queryBus.execute<ListParkingQuery, Record<string, ParkingSummary>>(new ListParkingQuery(samples))
    this.logger.info({ reasons }, 'Parking queue summary')
  }

  @Command({
    command: 'parking:show',
    description: 'Show a parked case and its current ledger revision',
    options: [caseFlag],
  })
  public async show(options: unknown): Promise<void> {
    const { caseId } = caseOptions.parse(options)
    const detail = await this.queryBus.execute<ShowParkingCaseQuery, ParkingCaseDetail>(new ShowParkingCaseQuery(caseId))
    this.logger.info({ detail }, 'Parked event details')
  }

  @Command({
    command: 'parking:redrive',
    description: 'Republish parking messages selected by case ID or reason',
    options: [{ ...caseFlag, required: false }, { flags: '--limit <n>', required: false }, { flags: '--reason <reason>', required: false }],
  })
  public async redrive(options: unknown): Promise<void> {
    const request = redriveOptions.parse(options)
    const selector = 'caseId' in request ? { caseKey: request.caseId } : request
    const result = await this.commandBus.execute<RedriveParkingCommand, Result<number, ParkingReasonNotRedrivableError>>(
      new RedriveParkingCommand(selector),
    )
    if (result.isErr()) throw result.unwrapErr()
    this.logger.info({ moved: result.unwrap(), request }, 'Parked events republished')
  }

  @Command({
    command: 'parking:discard',
    description: 'Audit and remove a parked case after an explicit operator decision',
    options: [caseFlag, noteFlag],
  })
  public async discard(options: unknown): Promise<void> {
    const request = discardOptions.parse(options)
    const result = await this.commandBus.execute<DiscardParkedCaseCommand, Result<number, ParkingCaseNotFoundError>>(
      new DiscardParkedCaseCommand(request.caseId, request.note),
    )
    if (result.isErr()) throw result.unwrapErr()
    this.logger.info({ caseKey: request.caseId, removed: result.unwrap() }, 'Parking discard audited')
  }

  @Command({
    command: 'parking:resettle',
    description: 'Apply the corrected settlement from parking after a reviewed decision',
    options: [caseFlag, { flags: '--by <name>', required: true }, noteFlag],
  })
  public async resettle(options: unknown): Promise<void> {
    const request = correctionOptions.parse(options)
    const result = await this.commandBus.execute<ResettleParkedCaseCommand, Result<number, ResettleParkedCaseError>>(
      new ResettleParkedCaseCommand(request.caseId, request.by, request.note),
    )
    if (result.isErr()) throw result.unwrapErr()
    this.logger.info({ caseKey: request.caseId, resettled: result.unwrap() }, 'Parking resettlement audited')
  }
}
