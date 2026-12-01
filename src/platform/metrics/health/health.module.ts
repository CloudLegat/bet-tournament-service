import { type DynamicModule, Module, type Type } from '@nestjs/common'
import { TerminusModule } from '@nestjs/terminus'
import { Logger } from 'nestjs-pino'

import type { BootstrapMode } from '@/platform/bootstrap/types/bootstrap-mode'
import type { CreateModuleParams } from '@/platform/bootstrap/types/create-module-params'

import { ZodConfigModule } from '@/platform/config/zod-config.module'
import { RabbitMQConsumerEnv } from '@/platform/messaging/rabbitmq/configs/envs/rabbitmq.env'
import { RabbitMQConsumerConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-consumer.config'

import { CliController } from './controllers/cli.controller'
import { HealthController } from './controllers/health.controller'
import { HealthIndicatorsCollector } from './health-indicators-collector'

const controllers: Record<BootstrapMode, Type[]> = {
  cli: [],
  consumer: [],
  web: [HealthController],
}

const providers: Record<BootstrapMode, Type[]> = {
  cli: [HealthIndicatorsCollector, CliController],
  consumer: [],
  web: [HealthIndicatorsCollector],
}

@Module({})
export class HealthModule {
  public static forRootAsync({ envs, mode }: CreateModuleParams): DynamicModule {
    return {
      controllers: controllers[mode],
      imports: [
        TerminusModule.forRoot({ logger: Logger }),
        ...(mode === 'cli' ? [ZodConfigModule.forFeature({ configs: [RabbitMQConsumerConfig], source: envs, zodEnvs: [RabbitMQConsumerEnv] })] : []),
      ],
      module: HealthModule,
      providers: providers[mode],
    }
  }
}
