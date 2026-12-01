import { Injectable } from '@nestjs/common'

import type { PublicationTarget } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'

import { RabbitMQPublisherEnv } from './envs/rabbitmq.env'
import { RabbitMQPublisherConfigurationError } from './rabbitmq-publisher-configuration.error'

@Injectable()
export class RabbitMQPublisherConfig {
  private readonly urls: Record<PublicationTarget, string | undefined>

  public constructor(env: RabbitMQPublisherEnv) {
    this.urls = {
      outbox: env.RABBITMQ_OUTBOX_URL,
      parking: env.RABBITMQ_CONSUMER_URL,
      producer: env.RABBITMQ_PRODUCER_URL,
      redrive: env.RABBITMQ_REDRIVE_URL,
    }
  }

  public url(target: PublicationTarget): string {
    const url = this.urls[target]
    if (url === undefined) throw new RabbitMQPublisherConfigurationError(target)

    return url
  }
}
