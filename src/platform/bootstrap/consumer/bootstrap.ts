import type { INestMicroservice } from '@nestjs/common'
import type { MicroserviceOptions } from '@nestjs/microservices'
import type { DataSource } from 'typeorm'

import { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface'
import { NestFactory } from '@nestjs/core'
import { Logger } from 'nestjs-pino'

import { DatabaseModule } from '@/platform/database/database.module'
import { RabbitMQConsumerEnv } from '@/platform/messaging/rabbitmq/configs/envs/rabbitmq.env'
import { RabbitMQConsumerConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-consumer.config'
import { MetricsEnv } from '@/platform/metrics/prometheus/configs/envs/metrics.env'
import { MetricsConfig } from '@/platform/metrics/prometheus/configs/metrics.config'
import { PrometheusMetrics } from '@/platform/metrics/prometheus/prometheus-metrics.module'

import { ConsumerReadiness } from './consumer-readiness'
import { ConsumerModule } from './consumer.module'

export const start = async (envs: NodeJS.ProcessEnv): Promise<INestMicroservice> => {
  const config = new RabbitMQConsumerConfig(RabbitMQConsumerEnv.schema.parse(envs))
  const metricsConfig = new MetricsConfig(MetricsEnv.schema.parse(envs))
  const [rabbitmq] = config.createMicroserviceConfigs()
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    ConsumerModule.forRootAsync({ envs }), Object.assign(new NestApplicationContextOptions(), rabbitmq.options, { bufferLogs: true }),
  )
  const logger = app.get(Logger)
  app.useLogger(logger)
  app.enableShutdownHooks()

  try {
    await app.listen()
    const readiness = new ConsumerReadiness(app.get<DataSource>(DatabaseModule.dataSourceToken()), rabbitmq.options.strategy)
    await app.get(PrometheusMetrics).start(metricsConfig.port, () => readiness.check())
    logger.log(`Listening on ${rabbitmq.name}`)

    return app
  } catch (error) {
    await app.close()
    throw error
  }
}
