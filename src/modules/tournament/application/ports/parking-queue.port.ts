import type { Result } from 'oxide.ts'

import { z } from 'zod'

export const PARKING_QUEUE_PORT = Symbol('PARKING_QUEUE_PORT')

export const redriveReason = z.enum(['delivery_limit', 'invalid_payload', 'unknown_currency', 'unknown_type'])
export const parkingCategory = redriveReason.or(z.enum(['payload_conflict', 'player_mismatch']))
export type ParkingCategory = z.infer<typeof parkingCategory> | 'unclassified'
export const parkingCaseKey = z.string().regex(/^[a-f0-9]{64}$/)

export type ParkingSelector = { caseKey: string } | { limit: number, reason: ParkingCategory }
export type ParkingDisposition = 'remove' | 'republish'

export interface ParkedEvent {
  betId: string | undefined
  caseKey: string
  diagnostic: string | undefined
  messageId: string | undefined
  parkedRevision: number | undefined
  payload: unknown
  reason: ParkingCategory
  requestReinstatement: boolean
  tournamentId: string
  type: string
}

export interface ParkingSummary {
  count: number
  oldestAgeSeconds: number | null
  sampleBetIds: string[]
  sampleCaseKeys: string[]
  sampleMessageIds: string[]
}

export interface ParkingQueuePort {
  find(caseKey: string): Promise<ParkedEvent | undefined>
  process<E>(selector: ParkingSelector, decide: (event: ParkedEvent) => Promise<Result<ParkingDisposition, E>>): Promise<Result<number, E>>
  summarize(sampleSize: number): Promise<Record<string, ParkingSummary>>
}
