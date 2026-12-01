export class FinalizationQueueNotEmptyError extends Error {
  public constructor(public readonly queue: string) {
    super(`Finalization requires an empty queue: ${queue}`)
    this.name = 'FinalizationQueueNotEmptyError'
  }
}
