export class InvalidPayloadError extends Error {
  public constructor() {
    super('Payload failed event schema validation')
    this.name = 'InvalidPayloadError'
  }
}
