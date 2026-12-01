import type { DynamicModule } from '@nestjs/common'

import type { CreateModuleParams } from '@/platform/bootstrap/types/create-module-params'

import { TournamentModule } from './tournament/tournament.module'

export const getModules = (params: CreateModuleParams): DynamicModule[] => [TournamentModule.forRootAsync(params)]
