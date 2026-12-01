import type { HealthCheckResult } from '@nestjs/terminus'

import { Controller, Get } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import { HealthCheck } from '@nestjs/terminus'

import { ApiStandardErrorResponses } from '@/modules/common/decorators/api-standard-response.decorator'
import { SkipResponseTransform } from '@/modules/common/decorators/skip-response-transform.decorator'
import { internalFailure, serviceUnavailableFailure } from '@/modules/common/exceptions/api-http.exception'

import { HealthIndicatorsCollector } from '../health-indicators-collector'
import { healthExample, HealthResponseDto } from './health-response.dto'

@ApiTags('Monitoring')
@Controller('health')
export class HealthController {
  public constructor(private readonly healthIndicatorsCollector: HealthIndicatorsCollector) {}

  @Get()
  @HealthCheck({ noCache: true, swaggerDocumentation: false })
  @SkipResponseTransform()
  @ApiOperation({
    description: 'Readiness probe. Checks whether PostgreSQL answers a query; the web process does not need a broker connection. The success body is the raw Terminus result for probes; failures use the standard error envelope.',
    summary: 'Check web readiness',
  })
  @ApiOkResponse({ description: 'PostgreSQL is reachable.', example: healthExample, type: HealthResponseDto })
  @ApiStandardErrorResponses(serviceUnavailableFailure, internalFailure)
  public async healthCheck(): Promise<HealthCheckResult> {
    return this.healthIndicatorsCollector.healthCheck()
  }
}
