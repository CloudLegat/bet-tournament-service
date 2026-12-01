import type { ConfirmChannel, GetMessage, Message } from 'amqplib'

import { createHash } from 'node:crypto'

import { z } from 'zod'

import { PARKING_QUEUE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'

export const PARKED_AT_HEADER = 'x-parked-at'
const PARKING_HEADERS = [
  PARKED_AT_HEADER, 'x-original-routing-key', 'x-parking-case-id', 'x-parking-error',
  'x-parking-reason', 'x-parking-ledger-revision', 'x-parking-tournament-id',
]

export function sourceProperties(message: Message): Message['properties'] {
  const { headers, ...properties } = message.properties
  const sourceHeaders = Object.fromEntries(Object.entries(headers ?? {}).filter(([key]) =>
    !PARKING_HEADERS.includes(key) && !/^(x-death$|x-(first|last)-death-|x-delivery-count$)/.test(key)))

  return { ...properties, headers: sourceHeaders }
}

export function parkingIdentity(message: Message, context: unknown[]): string {
  const properties = sourceProperties(message)
  const headers = Object.entries(properties.headers ?? {}).sort(([left], [right]) => left.localeCompare(right))

  return createHash('sha256').update(JSON.stringify([context, { ...properties, headers }])).update(message.content).digest('hex')
}

const deathHistory = z.array(z.object({ reason: z.string(), time: z.object({ value: z.number() }).optional() }))

export function readDeath(message: GetMessage): z.infer<typeof deathHistory>[number] | undefined {
  const parsed = deathHistory.safeParse(message.properties.headers?.['x-death'])

  return parsed.data?.[0]
}

export function parkedAt(message: GetMessage): number | undefined {
  const timestamp: unknown = readDeath(message)?.time?.value ?? message.properties.headers?.[PARKED_AT_HEADER]

  return typeof timestamp === 'number' ? timestamp : undefined
}

export async function* readyMessages(channel: ConfirmChannel): AsyncGenerator<GetMessage> {
  const first = await channel.get(PARKING_QUEUE, { noAck: false })
  if (first === false) return
  yield first
  for (let index = 0; index < first.fields.messageCount; index++) {
    const message = await channel.get(PARKING_QUEUE, { noAck: false })
    if (message === false) return
    yield message
  }
}
