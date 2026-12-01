export const TOURNAMENT_FINALIZED_EVENT = 'tournament.finalized'
export const STANDINGS_ADJUSTED_EVENT = 'tournament.standings_adjusted'

export interface TournamentFinalizedEvent {
  finalizedAt: string
  finalizedBy: string
  standingsCount: number
  top: { playerId: string, points: string, position: number }[]
  tournamentId: string
}

export interface StandingsAdjustedEvent {
  adjustmentId: string
  appliedAt: string
  betId: string
  deltaPoints: string
  frozenPosition: number | null
  playerId: string
  source: 'bet.rollback' | 'bet.settled' | 'parking:resettle'
  tournamentId: string
}
