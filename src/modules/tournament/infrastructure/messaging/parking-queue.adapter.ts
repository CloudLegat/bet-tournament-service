import type { ConfirmChannel, GetMessage } from 'amqplib'
import type { Result } from 'oxide.ts'

import { Inject, Injectable } from '@nestjs/common'
import { Ok } from 'oxide.ts'
import { z } from 'zod'

import type {
  ParkedEvent,
  ParkingCategory,
  ParkingDisposition,
  ParkingQueuePort,
  ParkingSelector,
  ParkingSummary,
} from '@/modules/tournament/application/ports/parking-queue.port'
import type { RabbitMQPublisherPort } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'

import { eventId, identifierSchema } from '@/modules/tournament/application/dto/input-validation.dto'
import { parkingCaseKey, parkingCategory } from '@/modules/tournament/application/ports/parking-queue.port'
import { TOURNAMENT_PORT, type TournamentPort } from '@/modules/tournament/application/ports/tournament.port'
import { RabbitMQPublisherConfig } from '@/platform/messaging/rabbitmq/configs/rabbitmq-publisher.config'
import { BETS_EXCHANGE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'
import { rmqIdentity, withConfirmChannel } from '@/platform/messaging/rabbitmq/rabbitmq-publisher'
import { RABBITMQ_PUBLISHER_PORT } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'

import { parkedAt, parkingIdentity, readDeath, readyMessages, sourceProperties } from './parking-messages'

const bodyId = z.object({ betId: eventId })

function decode(message: GetMessage): unknown {
  const body = message.content.toString('utf8')
  try {
    return JSON.parse(body) as unknown
  } catch {
    return body
  }
}

function originalRoutingKey(message: GetMessage): string {
  const original: unknown = message.properties.headers?.['x-original-routing-key']

  return typeof original === 'string' ? original : message.fields.routingKey
}

function caseKeyOf(message: GetMessage, tournamentId: string): string {
  const explicit = parkingCaseKey.safeParse(message.properties.headers?.['x-parking-case-id'])
  if (explicit.success) return explicit.data

  return parkingIdentity(message, [tournamentId, originalRoutingKey(message)])
}

function reasonOf(message: GetMessage): ParkingCategory {
  if (readDeath(message)?.reason === 'delivery_limit') return 'delivery_limit'

  return parkingCategory.safeParse(message.properties.headers?.['x-parking-reason']).data ?? 'unclassified'
}

function toParkedEvent(message: GetMessage, activeTournamentId: string): ParkedEvent {
  const { messageId, type } = rmqIdentity(message)
  const payload = decode(message)
  const headers = message.properties.headers
  const tournamentId = identifierSchema.safeParse(headers?.['x-parking-tournament-id']).data ?? activeTournamentId

  return {
    betId: bodyId.safeParse(payload).data?.betId,
    caseKey: caseKeyOf(message, tournamentId),
    diagnostic: z.string().safeParse(headers?.['x-parking-error']).data ?? readDeath(message)?.reason,
    messageId,
    parkedRevision: z.number().int().positive().safeParse(headers?.['x-parking-ledger-revision']).data,
    payload,
    reason: reasonOf(message),
    requestReinstatement: headers?.['x-resettle-request'] === true,
    tournamentId,
    type: type ?? originalRoutingKey(message),
  }
}

function addSample(samples: string[], { id, size }: { id: string | undefined, size: number }): void {
  if (id !== undefined && samples.length < size) samples.push(id)
}

interface SelectedMessage {
  event: ParkedEvent
  raw: GetMessage
}

@Injectable()
export class ParkingQueueAdapter implements ParkingQueuePort {
  public constructor(
    private readonly config: RabbitMQPublisherConfig,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
    @Inject(RABBITMQ_PUBLISHER_PORT) private readonly publisher: RabbitMQPublisherPort,
  ) {}

  public async find(caseKey: string): Promise<ParkedEvent | undefined> {
    return withConfirmChannel(this.config.url('redrive'), async (channel) => {
      for await (const { event } of this.selectedMessages(channel, { caseKey })) return event

      return undefined
    })
  }

  public async process<E>(
    selector: ParkingSelector,
    decide: (event: ParkedEvent) => Promise<Result<ParkingDisposition, E>>,
  ): Promise<Result<number, E>> {
    return withConfirmChannel(this.config.url('redrive'), async (channel) => this.processChannel({ channel, decide, selector }))
  }

  private async processChannel<E>({ channel, decide, selector }: {
    channel: ConfirmChannel
    decide: (event: ParkedEvent) => Promise<Result<ParkingDisposition, E>>
    selector: ParkingSelector
  }): Promise<Result<number, E>> {
    let settled = 0
    for await (const message of this.selectedMessages(channel, selector)) {
      const disposition = await decide(message.event)
      if (disposition.isErr()) return disposition.map(() => settled)
      await this.settle(channel, { disposition: disposition.unwrap(), message: message.raw })
      settled++
    }

    return Ok(settled)
  }

  public async summarize(sampleSize: number): Promise<Record<string, ParkingSummary>> {
    return withConfirmChannel(this.config.url('redrive'), async (channel) => this.summarizeChannel(channel, sampleSize))
  }

  private async* selectedMessages(channel: ConfirmChannel, selector: ParkingSelector): AsyncGenerator<SelectedMessage> {
    const limit = 'limit' in selector ? selector.limit : Infinity
    let count = 0
    for await (const message of this.matchingMessages(channel, selector)) {
      yield message
      if (++count === limit) return
    }
  }

  private async* matchingMessages(channel: ConfirmChannel, selector: ParkingSelector): AsyncGenerator<SelectedMessage> {
    const tournamentId = this.tournament.tournament.id
    for await (const raw of readyMessages(channel)) {
      const event = toParkedEvent(raw, tournamentId)
      if (this.matches(selector, event)) yield { event, raw }
    }
  }

  private matches(selector: ParkingSelector, event: ParkedEvent): boolean {
    if (event.tournamentId !== this.tournament.tournament.id) return false

    return 'caseKey' in selector ? event.caseKey === selector.caseKey : event.reason === selector.reason
  }

  private async summarizeChannel(channel: ConfirmChannel, size: number): Promise<Record<string, ParkingSummary>> {
    const now = Math.floor(Date.now() / 1000)
    const groups = new Map<ParkingCategory, ParkingSummary>()
    for await (const message of readyMessages(channel)) {
      const event = toParkedEvent(message, this.tournament.tournament.id)
      const summary = groups.get(event.reason) ?? { count: 0, oldestAgeSeconds: null, sampleBetIds: [], sampleCaseKeys: [], sampleMessageIds: [] }
      const timestamp = parkedAt(message)
      summary.count++
      if (timestamp !== undefined) summary.oldestAgeSeconds = Math.max(summary.oldestAgeSeconds ?? 0, now - timestamp)
      addSample(summary.sampleBetIds, { id: event.betId, size })
      addSample(summary.sampleCaseKeys, { id: event.caseKey, size })
      addSample(summary.sampleMessageIds, { id: event.messageId, size })
      groups.set(event.reason, summary)
    }

    return Object.fromEntries(groups)
  }

  private async settle(channel: ConfirmChannel, { disposition, message }: {
    disposition: ParkingDisposition
    message: GetMessage
  }): Promise<void> {
    if (disposition === 'republish') await this.republish(message)
    channel.ack(message)
  }

  private async republish(message: GetMessage): Promise<void> {
    await this.publisher.publish('redrive', [{
      body: message.content,
      exchange: BETS_EXCHANGE,
      options: sourceProperties(message),
      routingKey: originalRoutingKey(message),
    }])
  }
}
