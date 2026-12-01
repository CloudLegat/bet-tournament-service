export class StaleParkingCaseError extends Error {
  public constructor(caseKey: string, parkedRevision: number | undefined, currentRevision: number) {
    super(`Parking case ${caseKey} was parked at ledger revision ${parkedRevision?.toString() ?? 'unknown'}; current revision is ${String(currentRevision)}. Request a fresh correction for review.`)
    this.name = 'StaleParkingCaseError'
  }
}
