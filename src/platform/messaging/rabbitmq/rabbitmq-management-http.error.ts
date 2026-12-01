export class RabbitMQManagementHttpError extends Error {
  public constructor(public readonly status: number) {
    super(`RabbitMQ management HTTP ${String(status)}`)
    this.name = 'RabbitMQManagementHttpError'
  }
}
