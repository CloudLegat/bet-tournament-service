import { Inject } from '@nestjs/common'
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs'

import { RegisterTournamentCommand } from '@/modules/tournament/application/commands/register-tournament.command'
import { TOURNAMENT_REGISTRATION_PORT, type TournamentRegistrationPort } from '@/modules/tournament/application/ports/tournament-registration.port'

@CommandHandler(RegisterTournamentCommand)
export class RegisterTournamentCommandHandler implements ICommandHandler<RegisterTournamentCommand, Awaited<ReturnType<TournamentRegistrationPort['register']>>> {
  public constructor(@Inject(TOURNAMENT_REGISTRATION_PORT) private readonly registration: TournamentRegistrationPort) {}

  public async execute(): ReturnType<TournamentRegistrationPort['register']> {
    return this.registration.register()
  }
}
