import type { Timestamp } from '@/modules/tournament/domain/timestamp'

export const TOURNAMENT_METRICS_PORT = Symbol('TOURNAMENT_METRICS_PORT')

export type BetEventType = 'bet.rollback' | 'bet.settled'
export type ProcessingResult = 'applied' | 'ignored' | 'noop' | 'parked' | 'retry'
export type ParkingReason = 'invalid_payload' | 'payload_conflict' | 'player_mismatch' | 'unknown_currency' | 'unknown_type'
export type LeaderboardOutcome = 'client_error' | 'error' | 'not_found' | 'ok' | 'unavailable'

export interface TournamentMetricsPort {
  appliedSettlement(settledAt: Timestamp): void
  eventProcessed(type: BetEventType | 'unknown', result: ProcessingResult): void
  outboxPassFailed(): void
  outboxPublished(count: number): void
  parked(reason: ParkingReason): void
  startEventTimer(): () => void
  startLeaderboardTimer(): (outcome: LeaderboardOutcome) => void
}
