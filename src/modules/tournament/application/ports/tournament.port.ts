import type { TournamentWindow } from '@/modules/tournament/domain/tournament-window'

export const TOURNAMENT_PORT = Symbol('TOURNAMENT_PORT')

export interface Tournament {
  id: string
  name: string
  window: TournamentWindow
}

export const tournamentStatuses = ['active', 'finalizing', 'awaiting_review', 'final'] as const
export type TournamentStatus = typeof tournamentStatuses[number]

export interface TournamentPort {
  readonly tournament: Tournament
}
