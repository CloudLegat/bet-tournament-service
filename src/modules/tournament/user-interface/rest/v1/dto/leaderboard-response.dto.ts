import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger'

import type { TournamentStatus } from '@/modules/tournament/application/ports/tournament.port'

import { identifierPattern } from '@/modules/tournament/application/dto/input-validation.dto'
import { tournamentStatuses } from '@/modules/tournament/application/ports/tournament.port'

const exampleEntry = { player_id: 'player-2', points: '6.55', position: 1 }
const examplePersonal = { player_id: 'player-1', points: '0.00', position: null }
const exampleTournament = {
  ends_at: '2026-12-07T00:00:00.000Z',
  id: 'weekly-2026-49',
  name: 'Weekly cup',
  starts_at: '2026-11-30T00:00:00.000Z',
  status: 'active' as const,
}

export const leaderboardExample = {
  generated_at: '2026-12-01T21:21:30.497Z',
  me: examplePersonal,
  top: [exampleEntry],
  tournament: exampleTournament,
}

@ApiSchema({ description: 'A player with a positive score and a unique rank.' })
export class LeaderboardEntryDto {
  @ApiProperty({ description: 'Player identifier.', example: exampleEntry.player_id, nullable: false, pattern: identifierPattern.source })
  public readonly player_id!: string

  @ApiProperty({ description: 'Total points, truncated to two decimal places.', example: exampleEntry.points, nullable: false, pattern: '^\\d+\\.\\d{2}$' })
  public readonly points!: string

  @ApiProperty({ description: 'One-based rank.', example: exampleEntry.position, format: 'int32', minimum: 1, nullable: false, type: 'integer' })
  public readonly position!: number
}

@ApiSchema({ description: 'Score and rank for the player identified by the request header.' })
export class LeaderboardPlayerDto {
  @ApiProperty({ description: 'Player ID from X-Player-Id.', example: examplePersonal.player_id, nullable: false, pattern: identifierPattern.source })
  public readonly player_id!: string

  @ApiProperty({ description: 'Total points with two decimal places, or 0.00 without scored bets.', example: examplePersonal.points, nullable: false, pattern: '^\\d+\\.\\d{2}$' })
  public readonly points!: string

  @ApiProperty({ description: 'One-based rank, or null without positive points.', example: 101, format: 'int32', minimum: 1, nullable: true, type: 'integer' })
  public readonly position!: number | null
}

@ApiSchema({ description: 'Tournament identity, scoring window, and standings status.' })
export class LeaderboardTournamentDto {
  @ApiProperty({ description: 'Exclusive end of the scoring window.', example: exampleTournament.ends_at, format: 'date-time', nullable: false })
  public readonly ends_at!: string

  @ApiProperty({ description: 'Tournament identifier.', example: exampleTournament.id, nullable: false, pattern: identifierPattern.source })
  public readonly id!: string

  @ApiProperty({ description: 'Display name of the tournament.', example: exampleTournament.name, nullable: false })
  public readonly name!: string

  @ApiProperty({ description: 'Inclusive start of the scoring window.', example: exampleTournament.starts_at, format: 'date-time', nullable: false })
  public readonly starts_at!: string

  @ApiProperty({
    description: 'active during scoring, finalizing during grace, awaiting_review after grace, or final once the payout standings are frozen.',
    enum: tournamentStatuses,
    example: exampleTournament.status,
    nullable: false,
  })
  public readonly status!: TournamentStatus
}

@ApiSchema({ description: 'Leaderboard and tournament state from one database snapshot.' })
export class LeaderboardResponseDto {
  @ApiProperty({ description: 'Time the leaderboard snapshot was read.', example: leaderboardExample.generated_at, format: 'date-time', nullable: false })
  public readonly generated_at!: string

  @ApiPropertyOptional({ description: 'Personal score and rank. Present when X-Player-Id is supplied.', example: examplePersonal, nullable: false, type: LeaderboardPlayerDto })
  public readonly me?: LeaderboardPlayerDto

  @ApiProperty({ description: 'Up to 100 ranked players ordered by position.', example: leaderboardExample.top, maxItems: 100, nullable: false, type: [LeaderboardEntryDto] })
  public readonly top!: LeaderboardEntryDto[]

  @ApiProperty({ description: 'Tournament window and standings status.', example: exampleTournament, nullable: false, type: LeaderboardTournamentDto })
  public readonly tournament!: LeaderboardTournamentDto
}
