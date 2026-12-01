import type { IncomingMessage } from 'node:http'

import { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { Logger } from 'nestjs-pino'

import { registerMethodNotAllowedHandler } from '@/libs/method-not-allowed/method-not-allowed.plugin'
import { addResponseSchemaExamples } from '@/modules/common/decorators/api-standard-response.decorator'
import { requestId } from '@/platform/logging/request-id'
import { MetricsEnv } from '@/platform/metrics/prometheus/configs/envs/metrics.env'
import { MetricsConfig } from '@/platform/metrics/prometheus/configs/metrics.config'
import { documentPrometheusEndpoints } from '@/platform/metrics/prometheus/prometheus-metrics-open-api'
import { PrometheusMetrics } from '@/platform/metrics/prometheus/prometheus-metrics.module'

import { WebEnv } from './configs/envs/web.env'
import { WebConfig } from './configs/web.config'
import { WebModule } from './web.module'

export const start = async (envs: NodeJS.ProcessEnv): Promise<NestFastifyApplication> => {
  const webConfig = new WebConfig(WebEnv.schema.parse(envs))
  const metricsConfig = new MetricsConfig(MetricsEnv.schema.parse(envs))
  const fastifyAdapter = new FastifyAdapter({
    genReqId: (request: IncomingMessage) => {
      request.id = requestId(request)

      return request.id
    },
  })
  registerMethodNotAllowedHandler(fastifyAdapter.getInstance())
  const app = await NestFactory.create<NestFastifyApplication>(
    WebModule.forRootAsync({ envs }), fastifyAdapter, Object.assign(new NestApplicationContextOptions(), { bufferLogs: true }),
  )
  const logger = app.get(Logger)
  app.useLogger(logger)
  app.enableShutdownHooks()

  try {
    const swaggerConfig = new DocumentBuilder().setTitle('Bet tournament service').setVersion('1.0').build()
    const document = SwaggerModule.createDocument(app, swaggerConfig)
    addResponseSchemaExamples(document)
    const metricsPort = await app.get(PrometheusMetrics).start(metricsConfig.port)
    documentPrometheusEndpoints(document, metricsPort)
    SwaggerModule.setup('api', app, document)
    await app.listen(webConfig.port, '0.0.0.0')
    logger.log(`Web server listening on port ${String(webConfig.port)}`)

    return app
  } catch (error) {
    await app.close()
    throw error
  }
}
