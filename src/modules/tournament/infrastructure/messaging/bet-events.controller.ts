import type { Message } from 'amqplib'

import { createHash } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'

import { type BeforeApplicationShutdown, Controller, Inject } from '@nestjs/common'
import { CommandBus } from '@nestjs/cqrs'
import { Ctx, EventPattern, Payload, RmqContext } from '@nestjs/microservices'
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino'
import { Err, type Result } from 'oxide.ts'

import type { BetRollback, BetRollbackPayload } from '@/modules/tournament/application/dto/bet-event.dto'
import type { DatabaseAvailabilityPort } from '@/modules/tournament/application/ports/database-availability.port'
import type { BetScoreError, LedgerResult } from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import type { BetEventType, ParkingReason, TournamentMetricsPort } from '@/modules/tournament/application/ports/tournament-metrics.port'
import type { SettlementIntent } from '@/modules/tournament/domain/ledger-bet'

import { ApplyBetRollbackCommand } from '@/modules/tournament/application/commands/apply-bet-rollback.command'
import { ApplyBetSettledCommand } from '@/modules/tournament/application/commands/apply-bet-settled.command'
import { betRollbackSchema, betSettledSchema } from '@/modules/tournament/application/dto/bet-event.dto'
import { eventId } from '@/modules/tournament/application/dto/input-validation.dto'
import { InvalidPayloadError } from '@/modules/tournament/application/errors/invalid-payload.error'
import { PayloadConflictError } from '@/modules/tournament/application/errors/payload-conflict.error'
import { PlayerMismatchError } from '@/modules/tournament/application/errors/player-mismatch.error'
import { PointsOverflowError } from '@/modules/tournament/application/errors/points-overflow.error'
import { UnknownCurrencyError } from '@/modules/tournament/application/errors/unknown-currency.error'
import { UnknownEventTypeError } from '@/modules/tournament/application/errors/unknown-event-type.error'
import { DATABASE_AVAILABILITY_PORT } from '@/modules/tournament/application/ports/database-availability.port'
import { TOURNAMENT_METRICS_PORT } from '@/modules/tournament/application/ports/tournament-metrics.port'
import { Timestamp } from '@/modules/tournament/domain/timestamp'
import { isDatabaseConnectionError } from '@/platform/database/database-connection'
import { UNKNOWN_BET_EVENT } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'
import { rmqAck, rmqMessage, rmqNack } from '@/platform/messaging/rabbitmq/rabbitmq-ack'
import { rmqIdentity } from '@/platform/messaging/rabbitmq/rabbitmq-publisher'

import { waitForDatabase } from './database-recovery'
import { ParkingPublicationAdapter } from './parking-publication.adapter'

type PermanentFailure = BetScoreError | InvalidPayloadError | UnknownEventTypeError
type EventType = BetEventType | typeof UNKNOWN_BET_EVENT
type Applied = LedgerResult & { betId: string, settledAt?: Timestamp }

function rollbackWatermark(payload: BetRollbackPayload, message: Message): BetRollback {
  const { timestamp } = rmqIdentity(message)
  const sentAt = typeof timestamp === 'number' ? new Date(timestamp * 1000) : new Date()

  return {
    betId: payload.betId,
    playerId: payload.playerId,
    rolledBackAt: payload.rolledBackAt ?? Timestamp.fromDate(sentAt),
  }
}

@Controller()
export class BetEventsController implements BeforeApplicationShutdown {
  private readonly shutdown = new AbortController()
  private recovery: Promise<void> | undefined

  public constructor(
    private readonly commandBus: CommandBus,
    @Inject(DATABASE_AVAILABILITY_PORT) private readonly database: DatabaseAvailabilityPort,
    private readonly parking: ParkingPublicationAdapter,
    @InjectPinoLogger(BetEventsController.name) private readonly logger: PinoLogger,
    @Inject(TOURNAMENT_METRICS_PORT) private readonly metrics: TournamentMetricsPort,
  ) {}

  public beforeApplicationShutdown(): void {
    this.shutdown.abort()
  }

  @EventPattern(['bet.settled', 'bet.rollback', UNKNOWN_BET_EVENT])
  public async handle(@Payload() payload: unknown, @Ctx() context: RmqContext): Promise<void> {
    const type = context.getPattern() as EventType
    const message = rmqMessage(context)
    let scoring = true
    let acknowledged = false
    let finish: (() => void) | undefined

    try {
      finish = this.metrics.startEventTimer()
      const result = await this.dispatch({ message, payload, type })
      scoring = false
      await this.record({ message, payload, result, type })
      acknowledged = true
    } catch (error) {
      this.metrics.eventProcessed(type, 'retry')
      this.logger.warn({ err: error, messageId: rmqIdentity(message).messageId, type }, 'Delivery failed, retrying')
      await this.retry({ error: scoring ? error : undefined, message })
    } finally {
      this.complete({ acknowledged, context })
      finish?.()
    }
  }

  private async retry({ error, message }: { error: unknown, message: Message }): Promise<void> {
    if (isDatabaseConnectionError(error)) {
      this.recovery ??= waitForDatabase(this.database, this.shutdown.signal).finally(() => {
        this.recovery = undefined
      })
      await this.recovery.catch(() => undefined)

      return
    }

    const count: unknown = message.properties.headers?.['x-delivery-count']
    await setTimeout(typeof count === 'number' ? 50 * Math.min(count + 1, 5) : 50)
  }

  private async record({ message, payload, result, type }: {
    message: Message
    payload: unknown
    result: Result<Applied, PermanentFailure>
    type: EventType
  }): Promise<void> {
    if (result.isErr()) return this.park({ error: result.unwrapErr(), message, payload, type })

    const { betId, change, late, settledAt } = result.unwrap()
    this.metrics.eventProcessed(type, change)
    if (settledAt !== undefined && change === 'applied') this.metrics.appliedSettlement(settledAt)
    if (late) this.logger.warn({ betId, type }, 'Event applied after tournament grace')
  }

  private async park({ error, message, payload, type }: {
    error: PermanentFailure
    message: Message
    payload: unknown
    type: EventType
  }): Promise<void> {
    const reason = this.mapError(error)
    const revision = error instanceof PayloadConflictError ? error.ledgerRevision : undefined
    const caseKey = await this.parking.park(message, { error: error.message, reason, revision })
    const betId = typeof payload === 'object' && payload !== null ? eventId.safeParse(Reflect.get(payload, 'betId')).data : undefined
    this.metrics.parked(reason)
    this.metrics.eventProcessed(type, 'parked')
    this.logger.error({ betId: betId ?? null, caseKey, messageId: rmqIdentity(message).messageId ?? null, reason, type }, 'Bet event parked')
  }

  private mapError(error: PermanentFailure): ParkingReason {
    if (error instanceof InvalidPayloadError) return 'invalid_payload'
    if (error instanceof UnknownEventTypeError) return 'unknown_type'

    return this.mapScoreError(error)
  }

  private mapScoreError(error: BetScoreError): ParkingReason {
    if (error instanceof PointsOverflowError) return 'invalid_payload'
    if (error instanceof UnknownCurrencyError) return 'unknown_currency'
    if (error instanceof PayloadConflictError) return 'payload_conflict'
    if (error instanceof PlayerMismatchError) return 'player_mismatch'

    const exhaustive: never = error
    throw new Error(`Unhandled permanent failure: ${String(exhaustive)}`)
  }

  private async dispatch({ message, payload, type }: { message: Message, payload: unknown, type: EventType }): Promise<Result<Applied, PermanentFailure>> {
    switch (type) {
      case 'bet.settled':
        return this.settle(payload, message.properties.headers?.['x-resettle-request'] === true ? 'reinstatement' : 'settlement')
      case 'bet.rollback':
        return this.rollback(payload, message)
      case UNKNOWN_BET_EVENT:
        return Err(new UnknownEventTypeError())
    }
  }

  private async settle(payload: unknown, intent: SettlementIntent): Promise<Result<Applied, PermanentFailure>> {
    const event = betSettledSchema.safeParse(payload)
    if (!event.success) return Err(new InvalidPayloadError())
    const result = await this.commandBus.execute<ApplyBetSettledCommand, Result<LedgerResult, BetScoreError>>(
      new ApplyBetSettledCommand(event.data, intent),
    )

    return result.map((applied) => ({ ...applied, betId: event.data.betId, settledAt: event.data.settledAt }))
  }

  private async rollback(payload: unknown, message: Message): Promise<Result<Applied, PermanentFailure>> {
    const parsed = betRollbackSchema.safeParse(payload)
    if (!parsed.success) return Err(new InvalidPayloadError())
    const { messageId: id } = rmqIdentity(message)
    const messageId = id === undefined || id === ''
      ? `sha256:${createHash('sha256').update(message.fields.routingKey).update('\u0000').update(message.content).digest('hex')}`
      : id
    const event = rollbackWatermark(parsed.data, message)
    const result = await this.commandBus.execute<ApplyBetRollbackCommand, Result<LedgerResult, BetScoreError>>(
      new ApplyBetRollbackCommand(event, messageId),
    )

    return result.map((applied) => ({ ...applied, betId: event.betId }))
  }

  private complete({ acknowledged, context }: { acknowledged: boolean, context: RmqContext }): void {
    try {
      if (acknowledged) rmqAck(context)
      else rmqNack({ context, requeue: true })
    } catch (error) {
      this.logger.warn({ err: error }, 'Delivery channel closed before disposition')
    }
  }
}
