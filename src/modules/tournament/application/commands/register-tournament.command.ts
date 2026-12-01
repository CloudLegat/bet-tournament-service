import { Command } from '@nestjs/cqrs'

import type { TournamentRegistrationPort } from '@/modules/tournament/application/ports/tournament-registration.port'

export class RegisterTournamentCommand extends Command<Awaited<ReturnType<TournamentRegistrationPort['register']>>> {}
