import { type DynamicModule, Module } from '@nestjs/common'
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core'

import { GlobalExceptionFilter } from '@/modules/common/filters/global-exception.filter'
import { ResponseTransformInterceptor } from '@/modules/common/interceptors/response-transform.interceptor'
import { getModules } from '@/modules/get-modules'
import { DatabaseModule } from '@/platform/database/database.module'
import { PinoLoggerModule } from '@/platform/logging/pino-logger.module'
import { HealthModule } from '@/platform/metrics/health/health.module'
import { PrometheusMetricsModule } from '@/platform/metrics/prometheus/prometheus-metrics.module'

@Module({
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseTransformInterceptor },
  ],
})
export class WebModule {
  public static forRootAsync({ envs }: { envs: NodeJS.ProcessEnv }): DynamicModule {
    const params = { envs, mode: 'web' } as const

    return {
      imports: [
        PinoLoggerModule.forRootAsync({ envs }),
        DatabaseModule.forRootAsync({ envs }),
        PrometheusMetricsModule,
        HealthModule.forRootAsync(params),
        ...getModules(params),
      ],
      module: WebModule,
    }
  }
}
