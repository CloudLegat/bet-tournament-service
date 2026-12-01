export class ParkingReasonNotRedrivableError extends Error {
  public constructor(public readonly reason: string) {
    super(`Parking reason ${reason} cannot be redriven; resettle or discard the case`)
    this.name = 'ParkingReasonNotRedrivableError'
  }
}
