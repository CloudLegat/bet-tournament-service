import type { Provider, Type } from '@nestjs/common'

import { DynamicModule, Module } from '@nestjs/common'
import { CqrsModule } from '@nestjs/cqrs'

import type { BootstrapMode } from '@/platform/bootstrap/types/bootstrap-mode'

import { ApplyBetRollbackCommandHandler } from '@/modules/tournament/application/commands/handlers/apply-bet-rollback-command.handler'
import { ApplyBetSettledCommandHandler } from '@/modules/tournament/application/commands/handlers/apply-bet-settled-command.handler'
import { DiscardParkedCaseCommandHandler } from '@/modules/tournament/application/commands/handlers/discard-parked-case-command.handler'
import { FinalizeTournamentCommandHandler } from '@/modules/tournament/application/commands/handlers/finalize-tournament-command.handler'
import { RedriveParkingCommandHandler } from '@/modules/tournament/application/commands/handlers/redrive-parking-command.handler'
import { RegisterTournamentCommandHandler } from '@/modules/tournament/application/commands/handlers/register-tournament-command.handler'
import { ResettleParkedCaseCommandHandler } from '@/modules/tournament/application/commands/handlers/resettle-parked-case-command.handler'
import { ReviewAdjustmentsCommandHandler } from '@/modules/tournament/application/commands/handlers/review-adjustments-command.handler'
import { CURRENCY_RATES_PORT } from '@/modules/tournament/application/ports/currency-rates.port'
import { DATABASE_AVAILABILITY_PORT } from '@/modules/tournament/application/ports/database-availability.port'
import { LEADERBOARD_READ_PORT } from '@/modules/tournament/application/ports/leaderboard-read.port'
import { PARKING_DECISIONS_PORT } from '@/modules/tournament/application/ports/parking-decisions.port'
import { PARKING_QUEUE_PORT } from '@/modules/tournament/application/ports/parking-queue.port'
import { POST_FINAL_ADJUSTMENTS_PORT } from '@/modules/tournament/application/ports/post-final-adjustments.port'
import { QUEUE_STATE_PORT } from '@/modules/tournament/application/ports/queue-state.port'
import { SCORE_LEDGER_UNIT_OF_WORK_PORT } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import { STANDINGS_SNAPSHOT_PORT } from '@/modules/tournament/application/ports/standings-snapshot.port'
import { TOURNAMENT_METRICS_PORT } from '@/modules/tournament/application/ports/tournament-metrics.port'
import { TOURNAMENT_REGISTRATION_PORT } from '@/modules/tournament/application/ports/tournament-registration.port'
import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { GetLeaderboardQueryHandler } from '@/modules/tournament/application/queries/handlers/get-leaderboard-query.handler'
import { ListAdjustmentsQueryHandler } from '@/modules/tournament/application/queries/handlers/list-adjustments-query.handler'
import { ListParkingQueryHandler } from '@/modules/tournament/application/queries/handlers/list-parking-query.handler'
import { ShowParkingCaseQueryHandler } from '@/modules/tournament/application/queries/handlers/show-parking-case-query.handler'
import { CurrencyRatesAdapter } from '@/modules/tournament/infrastructure/configs/currency-rates.adapter'
import { TournamentEnv } from '@/modules/tournament/infrastructure/configs/envs/tournament.env'
import { TournamentAdapter } from '@/modules/tournament/infrastructure/configs/tournament.adapter'
import { DatabaseAvailabilityAdapter } from '@/modules/tournament/infrastructure/database/database-availability.adapter'
import { LeaderboardReadAdapter } from '@/modules/tournament/infrastructure/database/leaderboard-read.adapter'
import { ParkingDecisionsAdapter } from '@/modules/tournament/infrastructure/database/parking-decisions.adapter'
import { PostFinalAdjustmentsAdapter } from '@/modules/tournament/infrastructure/database/post-final-adjustments.adapter'
import { ScoreLedgerUnitOfWorkAdapter } from '@/modules/tournament/infrastructure/database/score-ledger-unit-of-work.adapter'
import { StandingsSnapshotAdapter } from '@/modules/tournament/infrastructure/database/standings-snapshot.adapter'
import { TournamentRegistrationAdapter } from '@/modules/tournament/infrastructure/database/tournament-registration.adapter'
import { BetScoreRevisionEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/bet-score-revision.entity'
import { BetScoreEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/bet-score.entity'
import { FinalStandingEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/final-standing.entity'
import { OutboxEventEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/outbox-event.entity'
import { ParkingDecisionEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/parking-decision.entity'
import { PlayerScoreEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/player-score.entity'
import { PostFinalAdjustmentEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/post-final-adjustment.entity'
import { TournamentEntity } from '@/modules/tournament/infrastructure/database/typeorm/entities/tournament.entity'
import { BetEventsController } from '@/modules/tournament/infrastructure/messaging/bet-events.controller'
import { OutboxRelayService } from '@/modules/tournament/infrastructure/messaging/outbox-relay.service'
import { ParkingPublicationAdapter } from '@/modules/tournament/infrastructure/messaging/parking-publication.adapter'
import { ParkingQueueAdapter } from '@/modules/tournament/infrastructure/messaging/parking-queue.adapter'
import { QueueStateAdapter } from '@/modules/tournament/infrastructure/messaging/queue-state.adapter'
import { PrometheusTournamentMetricsAdapter } from '@/modules/tournament/infrastructure/metrics/prometheus-tournament-metrics.adapter'
import { TournamentStateMetricsAdapter } from '@/modules/tournament/infrastructure/metrics/tournament-state-metrics.adapter'
import { ParkingCommand } from '@/modules/tournament/user-interface/parking.command'
import { ProducerCommand } from '@/modules/tournament/user-interface/producer.command'
import { LeaderboardV1Controller } from '@/modules/tournament/user-interface/rest/v1/controllers/leaderboard-v1.controller'
import { LeaderboardPresenter } from '@/modules/tournament/user-interface/rest/v1/presenters/leaderboard.presenter'
import { TournamentCommand } from '@/modules/tournament/user-interface/tournament.command'
import { BOOTSTRAP_MODE } from '@/platform/bootstrap/types/bootstrap-mode'
import { CreateModuleParams } from '@/platform/bootstrap/types/create-module-params'
import { ZodConfigModule } from '@/platform/config/zod-config.module'
import { DatabaseModule } from '@/platform/database/database.module'
import { RabbitMQManagementEnv, RabbitMQPublisherEnv } from '@/platform/messaging/rabbitmq/configs/envs/rabbitmq.env'
import { RabbitMQManagementConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-management.config'
import { RabbitMQPublisherConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-publisher.config'
import { RabbitMQPublisher } from '@/platform/messaging/rabbitmq/rabbitmq-publisher'
import { RABBITMQ_PUBLISHER_PORT } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'
import { PrometheusMetricsModule } from '@/platform/metrics/prometheus/prometheus-metrics.module'

const entities = [
  BetScoreEntity,
  BetScoreRevisionEntity,
  FinalStandingEntity,
  OutboxEventEntity,
  ParkingDecisionEntity,
  PlayerScoreEntity,
  PostFinalAdjustmentEntity,
  TournamentEntity,
]

const scoring: Provider[] = [
  { provide: CURRENCY_RATES_PORT, useExisting: CurrencyRatesAdapter },
  { provide: SCORE_LEDGER_UNIT_OF_WORK_PORT, useClass: ScoreLedgerUnitOfWorkAdapter },
  ApplyBetSettledCommandHandler,
]

const publishing: Provider = { provide: RABBITMQ_PUBLISHER_PORT, useClass: RabbitMQPublisher }

const providers: Record<BootstrapMode, Provider[]> = {
  cli: [
    ...scoring,
    publishing,
    { provide: TOURNAMENT_REGISTRATION_PORT, useExisting: TournamentRegistrationAdapter },
    { provide: PARKING_DECISIONS_PORT, useClass: ParkingDecisionsAdapter },
    { provide: PARKING_QUEUE_PORT, useClass: ParkingQueueAdapter },
    { provide: POST_FINAL_ADJUSTMENTS_PORT, useClass: PostFinalAdjustmentsAdapter },
    { provide: QUEUE_STATE_PORT, useClass: QueueStateAdapter },
    { provide: STANDINGS_SNAPSHOT_PORT, useClass: StandingsSnapshotAdapter },
    DiscardParkedCaseCommandHandler,
    FinalizeTournamentCommandHandler,
    ListAdjustmentsQueryHandler,
    ListParkingQueryHandler,
    ShowParkingCaseQueryHandler,
    RedriveParkingCommandHandler,
    RegisterTournamentCommandHandler,
    ResettleParkedCaseCommandHandler,
    ReviewAdjustmentsCommandHandler,
    ParkingCommand,
    ProducerCommand,
    TournamentCommand,
  ],
  consumer: [
    ...scoring,
    publishing,
    { provide: DATABASE_AVAILABILITY_PORT, useClass: DatabaseAvailabilityAdapter },
    { provide: TOURNAMENT_METRICS_PORT, useClass: PrometheusTournamentMetricsAdapter },
    ApplyBetRollbackCommandHandler,
    OutboxRelayService,
    ParkingPublicationAdapter,
    TournamentStateMetricsAdapter,
  ],
  web: [
    { provide: LEADERBOARD_READ_PORT, useClass: LeaderboardReadAdapter },
    { provide: TOURNAMENT_METRICS_PORT, useClass: PrometheusTournamentMetricsAdapter },
    GetLeaderboardQueryHandler,
    LeaderboardPresenter,
  ],
}

const controllers: Record<BootstrapMode, Type[]> = {
  cli: [],
  consumer: [BetEventsController],
  web: [LeaderboardV1Controller],
}

const rabbitMQ: Record<BootstrapMode, { configs: Type[], zodEnvs: (typeof RabbitMQManagementEnv | typeof RabbitMQPublisherEnv)[] }> = {
  cli: { configs: [RabbitMQManagementConfig, RabbitMQPublisherConfig], zodEnvs: [RabbitMQManagementEnv, RabbitMQPublisherEnv] },
  consumer: { configs: [RabbitMQPublisherConfig], zodEnvs: [RabbitMQPublisherEnv] },
  web: { configs: [], zodEnvs: [] },
}

@Module({})
export class TournamentModule {
  public static forRootAsync(params: CreateModuleParams): DynamicModule {
    const { envs, mode, registerTournament } = params

    return {
      controllers: controllers[mode],
      imports: [
        CqrsModule,
        DatabaseModule.forFeature(entities),
        ZodConfigModule.forFeature({
          configs: [TournamentAdapter, CurrencyRatesAdapter, ...rabbitMQ[mode].configs],
          source: envs,
          zodEnvs: [TournamentEnv, ...rabbitMQ[mode].zodEnvs],
        }),
        ...(mode === 'cli' ? [] : [PrometheusMetricsModule]),
      ],
      module: TournamentModule,
      providers: [
        { provide: BOOTSTRAP_MODE, useValue: mode },
        { provide: TOURNAMENT_PORT, useExisting: TournamentAdapter },
        TournamentRegistrationAdapter,
        ...(registerTournament === true ? [] : [{
          inject: [TournamentRegistrationAdapter],
          provide: 'TOURNAMENT_BINDING',
          useFactory: async (registration: TournamentRegistrationAdapter): Promise<void> => registration.verify(),
        }]),
        ...providers[mode],
      ],
    }
  }
}
