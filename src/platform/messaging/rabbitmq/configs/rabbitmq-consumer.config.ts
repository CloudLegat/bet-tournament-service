import { Injectable } from '@nestjs/common'
import { Transport, type MicroserviceOptions, type RmqOptions } from '@nestjs/microservices'

import type { MicroserviceConfig } from '@/platform/messaging/types/microservice-config'
import type { MicroserviceConfigProvider } from '@/platform/messaging/types/microservice-config-provider'

import { RabbitMQServer } from '@/platform/messaging/rabbitmq/rabbitmq-server'

import { RabbitMQConsumerEnv } from './envs/rabbitmq.env'
import { BET_EVENTS_QUEUE, RabbitMQQueueOptions, UNKNOWN_BET_EVENT } from './rabbitmq-queue-options'

@Injectable()
export class RabbitMQConsumerConfig implements MicroserviceConfigProvider {
  public constructor(private readonly env: RabbitMQConsumerEnv) {}

  public get url(): string {
    return this.env.RABBITMQ_CONSUMER_URL
  }

  public createMicroserviceConfigs(): [MicroserviceConfig & { options: MicroserviceOptions & { strategy: RabbitMQServer } }] {
    const options: NonNullable<RmqOptions['options']> = {
      deserializer: {
        deserialize: (data: unknown, properties: { tournamentRoutingKey?: unknown, type?: unknown } | undefined) => {
          const type = properties?.type ?? properties?.tournamentRoutingKey
          const pattern = type === 'bet.settled' || type === 'bet.rollback' ? type : UNKNOWN_BET_EVENT

          return { data, pattern }
        },
      },
      noAck: false,
      prefetchCount: this.env.RABBITMQ_PREFETCH,
      queue: BET_EVENTS_QUEUE,
      queueOptions: RabbitMQQueueOptions,
      socketOptions: { heartbeatIntervalInSeconds: 10, reconnectTimeInSeconds: 2 },
      urls: [this.env.RABBITMQ_CONSUMER_URL],
    }

    return [{ name: BET_EVENTS_QUEUE, options: { options, strategy: new RabbitMQServer(options), transport: Transport.RMQ } }]
  }
}
