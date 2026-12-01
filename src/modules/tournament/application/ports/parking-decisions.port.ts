import type { ParkingCategory } from '@/modules/tournament/application/ports/parking-queue.port'

export const PARKING_DECISIONS_PORT = Symbol('PARKING_DECISIONS_PORT')

export interface ParkingDecisionsPort {
  recordDiscard(decision: {
    betId: string | undefined
    caseKey: string
    messageId: string | undefined
    note: string
    reason: ParkingCategory
    tournamentId: string
  }): Promise<void>
}
