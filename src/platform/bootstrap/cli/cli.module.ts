import { type DynamicModule, Module } from '@nestjs/common'
import { ConsoleModule } from 'nestjs-console'

import { getModules } from '@/modules/get-modules'
import { DatabaseModule } from '@/platform/database/database.module'
import { LoggerLevel } from '@/platform/logging/configs/envs/logger.env'
import { PinoLoggerModule } from '@/platform/logging/pino-logger.module'
import { HealthModule } from '@/platform/metrics/health/health.module'

@Module({})
export class CliModule {
  public static forRootAsync({ envs, registerTournament = false }: { envs: NodeJS.ProcessEnv, registerTournament?: boolean }): DynamicModule {
    const params = { envs, mode: 'cli', registerTournament } as const

    return {
      imports: [
        ConsoleModule,
        PinoLoggerModule.forRootAsync({ envs: { ...envs, LOG_LEVEL: envs['LOG_LEVEL'] ?? LoggerLevel.warn } }),
        DatabaseModule.forRootAsync({ envs }),
        HealthModule.forRootAsync(params),
        ...getModules(params),
      ],
      module: CliModule,
    }
  }
}
