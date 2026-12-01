export class RabbitMQPublisherConfigurationError extends Error {
  public constructor(target: string) {
    super(`RabbitMQ publisher URL is required for ${target}`)
    this.name = 'RabbitMQPublisherConfigurationError'
  }
}
