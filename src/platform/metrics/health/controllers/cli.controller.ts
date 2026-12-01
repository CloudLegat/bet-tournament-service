import { ServiceUnavailableException } from '@nestjs/common'
import { Command, Console } from 'nestjs-console'

import { HealthIndicatorsCollector } from '@/platform/metrics/health/health-indicators-collector'

@Console({ command: 'common' })
export class CliController {
  public constructor(private readonly healthIndicatorsCollector: HealthIndicatorsCollector) {}

  @Command({ command: 'health' })
  public async healthCommand(): Promise<void> {
    const healthResult = await this.healthIndicatorsCollector.healthCheck()

    if (healthResult.status === 'error') {
      throw new ServiceUnavailableException(healthResult)
    }
  }
}
