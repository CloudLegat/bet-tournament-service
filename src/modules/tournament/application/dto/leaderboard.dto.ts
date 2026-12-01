import type { TournamentStatus } from '@/modules/tournament/application/ports/tournament.port'

export interface LeaderboardEntry {
  playerId: string
  points: string
  position: number
}

export interface LeaderboardPlayer {
  playerId: string
  points: string
  position: number | null
}

export interface LeaderboardSnapshot {
  generatedAt: string
  me?: LeaderboardPlayer
  top: LeaderboardEntry[]
  tournament: {
    endsAt: string
    id: string
    name: string
    startsAt: string
    status: TournamentStatus
  }
}
