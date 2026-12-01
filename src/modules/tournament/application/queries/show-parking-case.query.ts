import type { ParkedEvent } from '@/modules/tournament/application/ports/parking-queue.port'

export interface ParkingCaseDetail extends ParkedEvent {
  currentRevision: number | null
}

export class ShowParkingCaseQuery {
  public constructor(public readonly caseKey: string) {}
}
