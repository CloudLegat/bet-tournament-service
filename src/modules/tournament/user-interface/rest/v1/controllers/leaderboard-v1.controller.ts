import { Controller, Get, Headers, HttpCode, HttpStatus, Inject, Param } from '@nestjs/common'
import { QueryBus } from '@nestjs/cqrs'
import { ApiHeader, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger'
import { type Result } from 'oxide.ts'

import type { HttpFailure } from '@/modules/common/interfaces/api-response.interface'
import type { LeaderboardSnapshot } from '@/modules/tournament/application/dto/leaderboard.dto'
import type { LeaderboardError } from '@/modules/tournament/application/ports/leaderboard-read.port'
import type { LeaderboardOutcome, TournamentMetricsPort } from '@/modules/tournament/application/ports/tournament-metrics.port'

import { ApiStandardErrorResponses, ApiStandardResponse } from '@/modules/common/decorators/api-standard-response.decorator'
import { ApiHttpException, internalFailure, serviceUnavailableFailure } from '@/modules/common/exceptions/api-http.exception'
import { HttpStatusReason } from '@/modules/common/interfaces/api-response.interface'
import { identifierPattern, identifierSchema } from '@/modules/tournament/application/dto/input-validation.dto'
import { LeaderboardUnavailableError } from '@/modules/tournament/application/errors/leaderboard-unavailable.error'
import { TournamentNotFoundError } from '@/modules/tournament/application/errors/tournament-not-found.error'
import { TOURNAMENT_METRICS_PORT } from '@/modules/tournament/application/ports/tournament-metrics.port'
import { GetLeaderboardQuery } from '@/modules/tournament/application/queries/get-leaderboard.query'

import { leaderboardExample, LeaderboardResponseDto } from '../dto/leaderboard-response.dto'
import { LeaderboardPresenter } from '../presenters/leaderboard.presenter'

const invalid = (field: 'X-Player-Id' | 'tournamentId', location: 'headers' | 'params'): HttpFailure => ({
  description: `Malformed ${field}`,
  reason: HttpStatusReason.VALIDATION_ERROR,
  status: HttpStatus.BAD_REQUEST,
  validation: [{ code: 'invalid_format', expected: identifierPattern.source, message: `Malformed ${field}`, path: [location, field] }],
})

const malformedHeader = invalid('X-Player-Id', 'headers')
const malformedTournamentId = invalid('tournamentId', 'params')
const tournamentNotFound: HttpFailure = {
  description: 'No tournament with this ID exists.',
  reason: HttpStatusReason.RESOURCE_DOES_NOT_EXIST,
  status: HttpStatus.NOT_FOUND,
}

@ApiTags('Leaderboard')
@Controller('api/v1/tournaments')
export class LeaderboardV1Controller {
  public constructor(
    private readonly queryBus: QueryBus,
    private readonly leaderboardPresenter: LeaderboardPresenter,
    @Inject(TOURNAMENT_METRICS_PORT) private readonly metrics: TournamentMetricsPort,
  ) {}

  @Get(':tournamentId/leaderboard')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    description: 'Returns the tournament and up to 100 players ranked by exact points descending, then by the earliest last scoring settlement, then by player ID ascending. X-Player-Id adds that player’s rank even beyond the top 100, with 0.00 points and null position when the player has no positive score. Once final, standings come from the frozen payout snapshot.',
    summary: 'Read the tournament leaderboard',
  })
  @ApiParam({
    description: 'Tournament identifier.',
    example: leaderboardExample.tournament.id,
    name: 'tournamentId',
    schema: { maxLength: 64, minLength: 1, pattern: identifierPattern.source, type: 'string' },
  })
  @ApiHeader({
    description: 'Optional player ID supplied by the trusted gateway.',
    name: 'X-Player-Id',
    required: false,
    schema: { example: 'player-1', maxLength: 64, minLength: 1, nullable: false, pattern: identifierPattern.source, type: 'string' },
  })
  @ApiStandardResponse(LeaderboardResponseDto, { description: 'Tournament standings.', example: leaderboardExample })
  @ApiStandardErrorResponses(malformedHeader, malformedTournamentId, tournamentNotFound, serviceUnavailableFailure, internalFailure)
  public async getLeaderboard(
    @Param('tournamentId') tournamentId: unknown,
    @Headers('x-player-id') playerId: unknown,
  ): Promise<LeaderboardResponseDto> {
    const finish = this.metrics.startLeaderboardTimer()
    let outcome: LeaderboardOutcome = 'error'

    try {
      const tournament = identifierSchema.safeParse(tournamentId)
      const player = identifierSchema.optional().safeParse(playerId)
      if (!tournament.success || !player.success) {
        outcome = 'client_error'
        throw new ApiHttpException(tournament.success ? malformedHeader : malformedTournamentId)
      }

      const result = await this.queryBus.execute<GetLeaderboardQuery, Result<LeaderboardSnapshot, LeaderboardError>>(
        new GetLeaderboardQuery(tournament.data, player.data),
      )
      if (result.isErr()) {
        const failure = this.mapError(result.unwrapErr())
        outcome = failure.outcome
        throw failure.exception
      }

      const response = this.leaderboardPresenter.present(result.unwrap())
      outcome = 'ok'

      return response
    } finally {
      finish(outcome)
    }
  }

  private mapError(error: LeaderboardError): { exception: ApiHttpException, outcome: LeaderboardOutcome } {
    if (error instanceof TournamentNotFoundError) {
      return { exception: new ApiHttpException(tournamentNotFound), outcome: 'not_found' }
    }

    if (error instanceof LeaderboardUnavailableError) {
      return { exception: new ApiHttpException(serviceUnavailableFailure, { cause: error.cause }), outcome: 'unavailable' }
    }

    const exhaustive: never = error
    throw new Error(`Unhandled leaderboard error: ${String(exhaustive)}`)
  }
}
