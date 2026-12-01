export class UnknownEventTypeError extends Error {
  public constructor() {
    super('Unknown AMQP event type')
    this.name = 'UnknownEventTypeError'
  }
}
