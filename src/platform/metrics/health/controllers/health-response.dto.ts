import { ApiProperty, ApiSchema } from '@nestjs/swagger'

const up = { status: 'up' as const }
const checks = { db: up }

export const healthExample = { details: checks, error: {}, info: checks, status: 'ok' as const }

@ApiSchema({ description: 'Result of the PostgreSQL readiness check.' })
class DatabaseHealthDto {
  @ApiProperty({ description: 'PostgreSQL answered the readiness query.', enum: ['up'], example: up.status, nullable: false })
  public status!: 'up'
}

@ApiSchema({ description: 'Readiness checks run by the web process.' })
class HealthChecksDto {
  @ApiProperty({ description: 'PostgreSQL readiness.', example: up, nullable: false, type: DatabaseHealthDto })
  public db!: DatabaseHealthDto
}

@ApiSchema({ description: 'Web readiness probe results.' })
export class HealthResponseDto {
  @ApiProperty({ description: 'All readiness checks.', example: checks, nullable: false, type: HealthChecksDto })
  public details!: HealthChecksDto

  @ApiProperty({ additionalProperties: false, description: 'Empty when the readiness checks pass.', example: {}, nullable: false, type: 'object' })
  public error!: object

  @ApiProperty({ description: 'Passing readiness checks.', example: checks, nullable: false, type: HealthChecksDto })
  public info!: HealthChecksDto

  @ApiProperty({ description: 'All readiness checks passed.', enum: ['ok'], example: healthExample.status, nullable: false })
  public status!: 'ok'
}
