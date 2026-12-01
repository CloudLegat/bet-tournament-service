import { type DynamicModule, Module } from '@nestjs/common'

import { getModules } from '@/modules/get-modules'
import { DatabaseModule } from '@/platform/database/database.module'
import { PinoLoggerModule } from '@/platform/logging/pino-logger.module'
import { PrometheusMetricsModule } from '@/platform/metrics/prometheus/prometheus-metrics.module'

@Module({})
export class ConsumerModule {
  public static forRootAsync({ envs }: { envs: NodeJS.ProcessEnv }): DynamicModule {
    return {
      imports: [
        PinoLoggerModule.forRootAsync({ envs }),
        DatabaseModule.forRootAsync({ envs }),
        PrometheusMetricsModule,
        ...getModules({ envs, mode: 'consumer' }),
      ],
      module: ConsumerModule,
    }
  }
}
