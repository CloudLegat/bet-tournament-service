export class PointsOverflowError extends Error {
  public constructor() {
    super('Score exceeds the supported bigint range')
    this.name = 'PointsOverflowError'
  }
}
