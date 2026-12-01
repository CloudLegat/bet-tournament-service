export class RabbitMQManagementConfigurationError extends Error {
  public constructor() {
    super('RABBITMQ_MANAGEMENT_URL, RABBITMQ_MANAGEMENT_USERNAME, and RABBITMQ_MANAGEMENT_PASSWORD are required')
    this.name = 'RabbitMQManagementConfigurationError'
  }
}
