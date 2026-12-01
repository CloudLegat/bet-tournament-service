import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const amqpUrl = z.url({ protocol: /^amqps?$/ })

export class RabbitMQConsumerEnv extends createZodDto(z.object({
  RABBITMQ_CONSUMER_URL: amqpUrl,
  RABBITMQ_PREFETCH: z.coerce.number().int().min(1).max(1000).default(20),
})) {}

export class RabbitMQPublisherEnv extends createZodDto(z.object({
  RABBITMQ_CONSUMER_URL: amqpUrl.optional(),
  RABBITMQ_OUTBOX_URL: amqpUrl.optional(),
  RABBITMQ_PRODUCER_URL: amqpUrl.optional(),
  RABBITMQ_REDRIVE_URL: amqpUrl.optional(),
})) {}

export class RabbitMQManagementEnv extends createZodDto(z.object({
  RABBITMQ_MANAGEMENT_PASSWORD: z.string().min(1).optional(),
  RABBITMQ_MANAGEMENT_URL: z.url({ protocol: /^https?$/ }).optional(),
  RABBITMQ_MANAGEMENT_USERNAME: z.string().min(1).optional(),
})) {}
