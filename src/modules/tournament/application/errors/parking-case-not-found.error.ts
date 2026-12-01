export class ParkingCaseNotFoundError extends Error {
  public constructor(public readonly caseKey: string) {
    super(`No parked event for case ${caseKey}`)
    this.name = 'ParkingCaseNotFoundError'
  }
}
