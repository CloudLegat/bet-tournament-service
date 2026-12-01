import type { Result } from 'oxide.ts'

import { CommandBus, QueryBus } from '@nestjs/cqrs'
import { Command, Console } from 'nestjs-console'
import { PinoLogger } from 'nestjs-pino'
import { z } from 'zod'

import type { FinalizeTournamentError } from '@/modules/tournament/application/commands/handlers/finalize-tournament-command.handler'
import type { AdjustmentReview, PostFinalAdjustment } from '@/modules/tournament/application/ports/post-final-adjustments.port'

import { FinalizeTournamentCommand } from '@/modules/tournament/application/commands/finalize-tournament.command'
import { RegisterTournamentCommand } from '@/modules/tournament/application/commands/register-tournament.command'
import { ReviewAdjustmentsCommand } from '@/modules/tournament/application/commands/review-adjustments.command'
import { identifierSchema } from '@/modules/tournament/application/dto/input-validation.dto'
import { ListAdjustmentsQuery } from '@/modules/tournament/application/queries/list-adjustments.query'
import { createCliResultLogger } from '@/platform/logging/cli-result-logger'

export const REGISTER_TOURNAMENT = 'tournament:register'

const decision = z.object({ by: z.string().trim().min(1).max(128), note: z.string().trim().min(1).max(2000) })
const adjustmentId = z.string().regex(/^[1-9]\d{0,18}$/).refine((id) => id.length < 19 || id <= '9223372036854775807')
const review = decision.extend({
  ids: z.string().transform((ids) => ids.split(',')).pipe(z.array(adjustmentId).min(1)),
  tournamentId: identifierSchema.optional(),
})
const tournamentFlag = { flags: '--tournament-id <id>', required: false }
const decisionFlags = [{ flags: '--by <name>', required: true }, { flags: '--note <text>', required: true }]

@Console()
export class TournamentCommand {
  private readonly logger: ReturnType<typeof createCliResultLogger>

  public constructor(
    private readonly commandBus: CommandBus,
    private readonly queryBus: QueryBus,
    logger: PinoLogger,
  ) {
    this.logger = createCliResultLogger(logger, TournamentCommand.name)
  }

  @Command({ command: REGISTER_TOURNAMENT, description: 'Register the configured tournament or add approved currencies' })
  public async register(): Promise<void> {
    const result = await this.commandBus.execute(new RegisterTournamentCommand())
    if (result.isErr()) throw result.unwrapErr()
    this.logger.info({ tournamentId: result.unwrap() }, 'Tournament registration verified')
  }

  @Command({
    command: 'tournament:finalize',
    description: 'Freeze standings after grace once both queues are drained and enqueue tournament.finalized',
    options: decisionFlags,
  })
  public async finalize(raw: unknown): Promise<void> {
    const { by, note } = decision.parse(raw)
    const result = await this.commandBus.execute<FinalizeTournamentCommand, Result<number, FinalizeTournamentError>>(
      new FinalizeTournamentCommand(by, note),
    )
    if (result.isErr()) throw result.unwrapErr()
    this.logger.info({ by, players: result.unwrap() }, 'Tournament standings frozen')
  }

  @Command({
    command: 'tournament:adjustments',
    description: 'List post-final adjustments awaiting prize-owner review (active tournament unless --tournament-id)',
    options: [tournamentFlag],
  })
  public async adjustments(raw: unknown): Promise<void> {
    const { tournamentId } = z.object({ tournamentId: identifierSchema.optional() }).parse(raw)
    const open = await this.queryBus.execute<ListAdjustmentsQuery, { adjustments: PostFinalAdjustment[], tournamentId: string }>(
      new ListAdjustmentsQuery(tournamentId),
    )
    this.logger.info({ ...open, count: open.adjustments.length }, 'Open post-final adjustments')
  }

  @Command({
    command: 'tournament:review-adjustments',
    description: 'Record the prize-owner decision for open post-final adjustments selected by --ids',
    options: [...decisionFlags, { flags: '--ids <ids>', required: true }, tournamentFlag],
  })
  public async reviewAdjustments(raw: unknown): Promise<void> {
    const { by, ids, note, tournamentId } = review.parse(raw)
    const reviewed = await this.commandBus.execute<ReviewAdjustmentsCommand, AdjustmentReview>(new ReviewAdjustmentsCommand(by, note, ids, tournamentId))
    this.logger.info({ by, ...reviewed }, 'Post-final adjustments reviewed')
  }
}
