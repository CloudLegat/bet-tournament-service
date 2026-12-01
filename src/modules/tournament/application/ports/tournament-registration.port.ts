import type { Result } from 'oxide.ts'

import type { TournamentBindingMismatchError } from '@/modules/tournament/application/errors/tournament-binding-mismatch.error'

export const TOURNAMENT_REGISTRATION_PORT = Symbol('TOURNAMENT_REGISTRATION_PORT')

export interface TournamentRegistrationPort {
  register(): Promise<Result<string, TournamentBindingMismatchError>>
}
