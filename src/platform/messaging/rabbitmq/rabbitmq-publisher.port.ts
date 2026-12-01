import type { Options } from 'amqplib'

export const RABBITMQ_PUBLISHER_PORT = Symbol('RABBITMQ_PUBLISHER_PORT')

export interface ConfirmedPublication {
  body: Buffer
  exchange: string
  options: Options.Publish
  routingKey: string
}

export type PublicationTarget = 'outbox' | 'parking' | 'producer' | 'redrive'

export interface RabbitMQPublisherPort {
  publish(target: PublicationTarget, publications: ConfirmedPublication[]): Promise<void>
}
