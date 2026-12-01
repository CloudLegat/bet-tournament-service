import { randomInt, randomUUID } from 'node:crypto'

import { Inject } from '@nestjs/common'
import { Command, Console } from 'nestjs-console'
import { PinoLogger } from 'nestjs-pino'
import { z } from 'zod'

import type { BetEventType } from '@/modules/tournament/application/ports/tournament-metrics.port'
import type { TournamentPort } from '@/modules/tournament/application/ports/tournament.port'

import { TOURNAMENT_PORT } from '@/modules/tournament/application/ports/tournament.port'
import { createCliResultLogger } from '@/platform/logging/cli-result-logger'
import { BETS_EXCHANGE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'
import { type ConfirmedPublication, RABBITMQ_PUBLISHER_PORT, type RabbitMQPublisherPort } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'

const optionsSchema = z.object({
  bets: z.coerce.number().int().min(1).max(1_000_000).optional(),
  burst: z.boolean().default(false),
  players: z.coerce.number().int().min(1).max(1_000_000).optional(),
  scenario: z.enum(['all', 'happy', 'chaos']).optional(),
})

interface ProducerOptions {
  bets: number
  burst: boolean
  players: number
  scenario: 'all' | 'happy' | 'chaos'
}

interface SyntheticSettled {
  betId: string
  currency: string
  playerId: string
  settledAt: string
  stake: string
  winAmount: string
}

const BATCH_SIZE = 256

const publication = (
  type: BetEventType,
  payload: { betId: string } & Record<string, unknown>,
): ConfirmedPublication => ({
  body: Buffer.from(JSON.stringify(payload)),
  exchange: BETS_EXCHANGE,
  options: {
    contentType: 'application/json',
    messageId: `${type}:${payload.betId}`,
    timestamp: Math.floor(Date.now() / 1000),
    type,
  },
  routingKey: type,
})

function shuffle(batch: ConfirmedPublication[]): ConfirmedPublication[] {
  const remaining = [...batch]
  const shuffled: ConfirmedPublication[] = []
  while (remaining.length > 0) {
    shuffled.push(...remaining.splice(randomInt(remaining.length), 1))
  }

  return shuffled
}

@Console()
export class ProducerCommand {
  private readonly logger: ReturnType<typeof createCliResultLogger>

  public constructor(
    @Inject(RABBITMQ_PUBLISHER_PORT) private readonly publisher: RabbitMQPublisherPort,
    @Inject(TOURNAMENT_PORT) private readonly tournament: TournamentPort,
    logger: PinoLogger,
  ) {
    this.logger = createCliResultLogger(logger, ProducerCommand.name)
  }

  @Command({
    command: 'producer',
    description: 'Publish synthetic tournament events with broker confirms',
    options: [
      { flags: '--players <n>', required: false },
      { flags: '--bets <n>', required: false },
      { flags: '--scenario <scenario>', required: false },
      { flags: '--burst', required: false },
    ],
  })
  public async run(rawOptions: unknown): Promise<void> {
    const args = optionsSchema.parse(rawOptions)
    const options: ProducerOptions = {
      bets: args.bets ?? (args.burst ? 100_000 : 20),
      burst: args.burst,
      players: args.players ?? (args.burst ? 10_000 : 5),
      scenario: args.scenario ?? (args.burst ? 'happy' : 'all'),
    }
    const runId = randomUUID()
    const start = performance.now()
    const published = await this.produce({ options, runId })
    this.logger.info({ durationMilliseconds: Math.round(performance.now() - start), published, runId }, 'Published confirmed bet events')
  }

  private async produce({ options, runId }: {
    options: ProducerOptions
    runId: string
  }): Promise<number> {
    const makeBet = this.betFactory({ options, runId })
    let published = 0
    for (let start = 0; start < options.bets; start += BATCH_SIZE) {
      const batch = Array.from({ length: Math.min(BATCH_SIZE, options.bets - start) }, (_, offset) =>
        publication('bet.settled', { ...makeBet(start + offset) }))

      await this.publisher.publish('producer', options.scenario === 'chaos' ? shuffle(batch) : batch)
      published += batch.length
    }

    if (options.scenario === 'happy') return published
    const extra = this.extraEvents({ first: makeBet(0), runId })
    await this.publisher.publish('producer', extra)

    return published + extra.length
  }

  private betFactory({ options, runId }: { options: ProducerOptions, runId: string }): (index: number) => SyntheticSettled {
    const { endsAt, startsAt } = this.tournament.tournament.window
    const start = startsAt.epochMilliseconds
    const end = endsAt.epochMilliseconds
    const first = Math.max(start, Math.min(Date.now() - options.bets, end - options.bets))
    const currencies = ['USD', 'EUR', 'BTC'] as const

    return (index) => {
      const currency = currencies[index % currencies.length] ?? 'USD'

      return {
        betId: `${runId}-${String(index + 1)}`,
        currency,
        playerId: `player-${String(index % options.players + 1)}`,
        settledAt: new Date(Math.max(start, Math.min(first + index, end - 1))).toISOString(),
        stake: currency === 'BTC' ? '0.00001000' : '2.00',
        winAmount: this.winAmount({ burst: options.burst, currency, index }),
      }
    }
  }

  private winAmount({ burst, currency, index }: { burst: boolean, currency: string, index: number }): string {
    if (!burst && index % 7 === 6) return '0'
    if (currency === 'BTC') return '0.00001234'

    return index % 2 === 0 ? '0.47' : '2.58'
  }

  private extraEvents({ first, runId }: { first: SyntheticSettled, runId: string }): ConfirmedPublication[] {
    const before = { ...first, betId: `${runId}-before` }
    const unknownType = publication('bet.settled', { ...first, betId: `${runId}-unknown-type` })

    return [...shuffle([
      publication('bet.settled', { ...first }),
      publication('bet.rollback', { ...first }),
      publication('bet.settled', { ...first, betId: `${runId}-invalid-amount`, winAmount: 2.5 }),
      publication('bet.settled', { ...first, betId: `${runId}-invalid-stake`, stake: '-1' }),
      publication('bet.settled', { ...first, betId: `${runId}-unknown-currency`, currency: 'ZZZ' }),
      { ...unknownType, options: { ...unknownType.options, messageId: `bet.unknown:${runId}-unknown-type`, type: 'bet.unknown' } },
    ]),
    publication('bet.rollback', { ...before }),
    publication('bet.settled', before)]
  }
}
