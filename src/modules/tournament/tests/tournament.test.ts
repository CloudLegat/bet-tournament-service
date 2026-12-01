import 'reflect-metadata'

import type { INestApplicationContext, INestMicroservice } from '@nestjs/common'
import type { NestFastifyApplication } from '@nestjs/platform-fastify'
import type { DataSource } from 'typeorm'

import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'

import { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface'
import { NestFactory } from '@nestjs/core'
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers'

import type { StandingsAdjustedEvent, TournamentFinalizedEvent } from '@/modules/tournament/application/dto/tournament-event.dto'
import type { LeaderboardResponseDto } from '@/modules/tournament/user-interface/rest/v1/dto/leaderboard-response.dto'
import type { ConfirmedPublication } from '@/platform/messaging/rabbitmq/rabbitmq-publisher.port'

import { ParkingCommand } from '@/modules/tournament/user-interface/parking.command'
import { TournamentCommand } from '@/modules/tournament/user-interface/tournament.command'
import { CliModule } from '@/platform/bootstrap/cli/cli.module'
import { start as startConsumer } from '@/platform/bootstrap/consumer/bootstrap'
import { start as startWeb } from '@/platform/bootstrap/web/bootstrap'
import { createMigrationDataSource } from '@/platform/database/migration-data-source'
import { BET_EVENTS_QUEUE, BETS_EXCHANGE, PARKING_EXCHANGE, PARKING_QUEUE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'
import { publishConfirmed, withConfirmChannel } from '@/platform/messaging/rabbitmq/rabbitmq-publisher'
import { PrometheusMetrics } from '@/platform/metrics/prometheus/prometheus-metrics.module'

const settledAt = '2021-06-01T00:00:00.000Z'
const later = '2021-06-01T00:00:01.000Z'
const definitions = 'ops/docker/rabbitmq'
const tournamentId = 'weekly-cup'
const prizeQueue = 'prizes.tournament-events'
let postgres: StartedTestContainer
let rabbit: StartedTestContainer
let web: NestFastifyApplication
let consumer: INestMicroservice
let cli: INestApplicationContext
let database: DataSource
let envs: NodeJS.ProcessEnv
let adminUrl: string
let delivered = 0

jest.setTimeout(150_000)

beforeAll(async () => {
  [postgres, rabbit] = await Promise.all([
    new GenericContainer('postgres:17.6-alpine3.22')
      .withEnvironment({ POSTGRES_DB: 'tournament', POSTGRES_PASSWORD: 'bootstrap-local', POSTGRES_USER: 'postgres' })
      .withCopyFilesToContainer([{ source: 'ops/docker/postgres/init-db-schema.sql', target: '/docker-entrypoint-initdb.d/init-db-schema.sql' }])
      .withExposedPorts(5432)
      .withWaitStrategy(Wait.forListeningPorts())
      .start(),
    new GenericContainer('rabbitmq:4.1.4-management-alpine')
      .withCopyFilesToContainer(['definitions.json', 'rabbitmq.conf', 'enabled_plugins'].map((name) => ({
        source: `${definitions}/${name}`,
        target: `/etc/rabbitmq/${name}`,
      })))
      .withExposedPorts(5672, 15672)
      .withWaitStrategy(Wait.forHttp('/api/overview', 15672).withBasicCredentials('tournament-admin', 'admin-local'))
      .start(),
  ])
  const broker = `${rabbit.getHost()}:${String(rabbit.getMappedPort(5672))}`
  adminUrl = `amqp://tournament-admin:admin-local@${broker}`
  envs = {
    DB_DATABASE: 'tournament',
    DB_HOST: postgres.getHost(),
    DB_PASSWORD: 'cli-local',
    DB_PORT: String(postgres.getMappedPort(5432)),
    DB_SSL: 'false',
    DB_USERNAME: 'tournament_cli',
    LOG_LEVEL: 'silent',
    METRICS_PORT: '0',
    PORT: '0',
    RABBITMQ_CONSUMER_URL: `amqp://tournament-consumer:consumer-local@${broker}`,
    RABBITMQ_MANAGEMENT_PASSWORD: 'monitor-local',
    RABBITMQ_MANAGEMENT_URL: `http://${rabbit.getHost()}:${String(rabbit.getMappedPort(15672))}`,
    RABBITMQ_MANAGEMENT_USERNAME: 'tournament-monitor',
    RABBITMQ_OUTBOX_URL: `amqp://tournament-outbox:outbox-local@${broker}`,
    RABBITMQ_PRODUCER_URL: `amqp://tournament-producer:producer-local@${broker}`,
    RABBITMQ_REDRIVE_URL: `amqp://tournament-redrive:redrive-local@${broker}`,
    TOURNAMENT_ENDS_AT: '2022-07-01T00:00:00Z',
    TOURNAMENT_GRACE_SECONDS: '0',
    TOURNAMENT_ID: tournamentId,
    TOURNAMENT_NAME: 'Weekly cup',
    TOURNAMENT_RATES: '{"USD":"1","EUR":"1.1","BTC":"50000"}',
    TOURNAMENT_STARTS_AT: '2020-01-01T00:00:00Z',
  }
  database = createMigrationDataSource({ ...envs, DB_PASSWORD: 'owner-local', DB_USERNAME: 'tournament_owner' })
  await database.initialize()
  await database.runMigrations()
  const options = Object.assign(new NestApplicationContextOptions(), { logger: false as const })
  const registration = await NestFactory.createApplicationContext(CliModule.forRootAsync({ envs, registerTournament: true }), options)
  try {
    await registration.get(TournamentCommand).register()
  } finally {
    await registration.close()
  }

  web = await startWeb({ ...envs, DB_PASSWORD: 'web-local', DB_USERNAME: 'tournament_web' })
  consumer = await startConsumer({ ...envs, DB_PASSWORD: 'consumer-local', DB_USERNAME: 'tournament_consumer' })
  cli = await NestFactory.createApplicationContext(CliModule.forRootAsync({ envs }), options)
})

afterAll(async () => {
  try {
    await Promise.all([cli?.close(), consumer?.close(), web?.close(), database?.destroy()])
  } finally {
    await Promise.all([rabbit?.stop(), postgres?.stop()])
  }
})

beforeEach(async () => {
  await database.query(`
    TRUNCATE main.bet_score_revisions, main.post_final_adjustments, main.bet_scores, main.player_scores,
      main.final_standings, main.parking_decisions, main.outbox_events
  `)
  await database.query(`
    UPDATE main.tournaments SET status = 'active', finalized_at = NULL, finalized_by = NULL, finalization_note = NULL
  `)
  await withConfirmChannel(adminUrl, async (channel) => {
    await channel.purgeQueue(prizeQueue)
  })
})

function settled({
  betId, currency = 'USD', playerId = 'player', time = settledAt, win = '1',
}: {
  betId: string
  currency?: string
  playerId?: string
  time?: string
  win?: string | number
}): ConfirmedPublication {
  return {
    body: Buffer.from(JSON.stringify({ betId, currency, playerId, settledAt: time, stake: '2', winAmount: win })),
    exchange: BETS_EXCHANGE,
    options: { contentType: 'application/json', messageId: `bet.settled:${betId}`, type: 'bet.settled' },
    routingKey: 'bet.settled',
  }
}

function rollback(betId: string, { playerId = 'player', rolledBackAt = later } = {}): ConfirmedPublication {
  return {
    body: Buffer.from(JSON.stringify({ betId, playerId, rolledBackAt })),
    exchange: BETS_EXCHANGE,
    options: { contentType: 'application/json', messageId: `bet.rollback:${betId}:${rolledBackAt}`, type: 'bet.rollback' },
    routingKey: 'bet.rollback',
  }
}

async function waitUntil(condition: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (await condition()) return
    await setTimeout(50)
  }

  throw new Error('Expected condition was not met in 15 seconds')
}

async function publish(messages: ConfirmedPublication[]): Promise<void> {
  const url = envs['RABBITMQ_PRODUCER_URL']
  if (url === undefined) throw new Error('Producer URL missing')
  await withConfirmChannel(url, (channel) => publishConfirmed(channel, messages))
}

async function expectDelivered(count: number): Promise<void> {
  delivered += count
  const { registry } = consumer.get(PrometheusMetrics)
  await waitUntil(async () => {
    const metrics = await registry.getMetricsAsJSON()
    const events = metrics.find((metric) => metric.name === 'tournament_bet_events_total')
    const successful = events?.values.filter((row) => row.labels['result'] !== 'retry') ?? []

    return successful.reduce((total, row) => total + row.value, 0) >= delivered
  })
}

async function send(...messages: ConfirmedPublication[]): Promise<void> {
  await publish(messages)
  await expectDelivered(messages.length)
}

async function parkingCaseId(reason?: string): Promise<string> {
  return withConfirmChannel(adminUrl, async (channel) => {
    const parked = await channel.get(PARKING_QUEUE, { noAck: false })
    if (parked === false) throw new Error('Expected a parked event')
    if (reason !== undefined) expect(parked.properties.headers?.['x-parking-reason']).toBe(reason)
    const caseId: unknown = parked.properties.headers?.['x-parking-case-id']
    if (typeof caseId !== 'string') throw new Error('Expected a parking case ID')

    return caseId
  })
}

async function brokerQueue(queue: string): Promise<{ consumers: number, messages: number, messages_unacknowledged: number }> {
  const headers = { Authorization: `Basic ${Buffer.from('tournament-monitor:monitor-local').toString('base64')}` }
  const url = new URL(`/api/queues/%2F/${queue}`, envs['RABBITMQ_MANAGEMENT_URL'])
  const response = await fetch(url, { headers })
  if (!response.ok) throw new Error(`RabbitMQ management HTTP ${String(response.status)}`)

  return await response.json() as { consumers: number, messages: number, messages_unacknowledged: number }
}

async function response(playerId?: string, tournament = tournamentId): Promise<Response> {
  const url = await web.getUrl()

  return fetch(`${url}/api/v1/tournaments/${tournament}/leaderboard`, playerId === undefined ? {} : { headers: { 'X-Player-Id': playerId } })
}

async function leaderboard(playerId?: string): Promise<LeaderboardResponseDto> {
  const result = await response(playerId)
  const body: unknown = await result.json()
  if (result.status !== 200) throw new Error(`Leaderboard ${String(result.status)}: ${JSON.stringify(body)}`)

  const { payload, ...envelope } = body as { http_code: number, meta: object, payload: LeaderboardResponseDto, status: string }
  expect(envelope).toEqual({ http_code: 200, meta: {}, status: 'success' })

  return payload
}

describe('Bet tournament service', () => {
  it('scores a settled bet using the configured USD conversion', async () => {
    await send(settled({ betId: 'converted', currency: 'BTC', win: '0.00001234' }))
    expect((await leaderboard('player')).top).toEqual([{ player_id: 'player', points: '0.61', position: 1 }])
  })

  it('acknowledges duplicate settlement without adding points twice', async () => {
    const event = settled({ betId: 'duplicate', win: '0.46' })
    await send(event, event)
    const sameWithOffset = settled({ betId: 'duplicate', time: '2021-06-01T02:00:00+02:00', win: '0.46000000' })
    await send(sameWithOffset)
    expect((await leaderboard('player')).me).toEqual({ player_id: 'player', points: '0.46', position: 1 })
  })

  it('rolls back the stored points and recomputes the remaining tie-break time', async () => {
    await send(
      settled({ betId: 'early', win: '0.69' }),
      settled({ betId: 'latest', time: later, win: '0.88' }),
      settled({ betId: 'other-bet', playerId: 'other', time: later, win: '0.69' }),
    )
    await send(rollback('latest', { playerId: 'different-message-player' }))
    expect((await leaderboard('player')).me?.points).toBe('1.57')
    await withConfirmChannel(adminUrl, async (channel) => {
      const message = await channel.get(PARKING_QUEUE, { noAck: false })
      if (message === false) throw new Error('Expected parked player mismatch')
      expect(message.properties.headers?.['x-parking-reason']).toBe('player_mismatch')
      expect(message.properties.headers?.['x-parking-error']).toBe('Player ID mismatch: incoming=different-message-player, stored=player')
      channel.ack(message)
    })
    await send(rollback('latest'))
    expect((await leaderboard()).top).toEqual([
      { player_id: 'player', points: '0.69', position: 1 },
      { player_id: 'other', points: '0.69', position: 2 },
    ])
    await send(rollback('early'), rollback('early'))
    expect((await leaderboard('player')).me).toEqual({ player_id: 'player', points: '0.00', position: null })
  })

  it('does not score a settlement after its rollback tombstone committed', async () => {
    await send(rollback('before'))
    await send(settled({ betId: 'before', win: '3.70' }))
    await send(settled({ betId: 'before', playerId: 'other' }))
    await withConfirmChannel(adminUrl, async (channel) => {
      const message = await channel.get(PARKING_QUEUE, { noAck: false })
      if (message === false) throw new Error('Expected parked tombstone mismatch')
      expect(message.properties.headers?.['x-parking-reason']).toBe('player_mismatch')
      expect(message.properties.headers?.['x-parking-error']).toBe('Player ID mismatch: incoming=other, stored=player')
      channel.ack(message)
    })
    expect((await leaderboard('player')).me).toEqual({ player_id: 'player', points: '0.00', position: null })
  })

  it('keeps totals exact across 50 concurrent settle/rollback pairs', async () => {
    await send(settled({ betId: 'baseline', win: '1.23' }))
    const pairs = Array.from({ length: 50 }, (_, index) => {
      const betId = `race-${String(index)}`
      const pair = [settled({ betId, win: '0.665451' }), rollback(betId)]

      return index % 2 === 0 ? pair : pair.reverse()
    })
    await send(...pairs.flat())
    expect((await leaderboard('player')).me?.points).toBe('1.23')
    const [row] = await database.query<{ points: string }[]>('SELECT points FROM main.player_scores WHERE player_id = $1', ['player'])
    expect(row?.points).toBe('1230000')
  })

  it('adds parallel settlements for one player with an exact sum', async () => {
    await send(...Array.from({ length: 120 }, (_, index) => settled({ betId: `sum-${String(index)}`, win: '0.123456' })))
    expect((await leaderboard('player')).me?.points).toBe('14.81')
    const [row] = await database.query<{ points: string }[]>('SELECT points FROM main.player_scores WHERE player_id = $1', ['player'])
    expect(row?.points).toBe('14814720')
  })

  it('parks invalid messages and unknown currencies with their reasons', async () => {
    const maxAmount = '9999999999999999999999.12345678'
    await send(
      settled({ betId: 'invalid', win: 1 }), settled({ betId: 'currency', currency: 'ZZZ' }),
      settled({ betId: 'above-precision', win: '10000000000000000000000' }),
      settled({ betId: 'overflow', win: maxAmount }),
      settled({ betId: 'outside', currency: 'ZZZ', time: '2022-07-01T00:00:00Z', win: maxAmount }),
    )
    const ignored: unknown = await database.query(
      'SELECT status, rate_used, points, win_amount FROM main.bet_scores WHERE bet_id = $1', ['outside'],
    )
    expect(ignored).toEqual([{ points: '0', rate_used: null, status: 'ignored_out_of_window', win_amount: maxAmount }])
    const reasons = await withConfirmChannel(adminUrl, async (channel) => {
      const items: unknown[] = []
      for (const _ of [1, 2, 3, 4]) {
        const parked = await channel.get(PARKING_QUEUE, { noAck: false })
        if (parked === false) throw new Error('Expected parked event')
        items.push([parked.properties.headers?.['x-parking-reason'], parked.properties.headers?.['x-parking-error']])
        expect(parked.properties.headers?.['x-original-routing-key']).toBe('bet.settled')
        expect(parked.properties.headers?.['x-parking-case-id']).toEqual(expect.any(String))
        channel.ack(parked)
      }

      return items
    })
    expect(reasons).toEqual(expect.arrayContaining([
      ['invalid_payload', 'Payload failed event schema validation'],
      ['invalid_payload', 'Score exceeds the supported bigint range'],
      ['unknown_currency', 'Currency has no configured USD rate'],
    ]))
    expect((await leaderboard()).top).toEqual([])
  })

  it('returns top 100, exact ranks and tie-breaks, with validated optional player lookup', async () => {
    await send(
      settled({ betId: 'tie-a', playerId: 'alice', win: '2.003' }),
      settled({ betId: 'tie-b', playerId: 'bob', win: '2.003' }),
      settled({ betId: 'tie-c', playerId: 'charlie', time: later, win: '2.003' }),
      settled({ betId: 'tie-small', playerId: 'aaron', win: '2.001' }),
      settled({ betId: 'loss', playerId: 'lost', win: '0' }),
      ...Array.from({ length: 100 }, (_, index) => {
        const id = `p-${String(index).padStart(3, '0')}`

        return settled({ betId: id, playerId: id })
      }),
    )
    const board = await leaderboard('p-099')
    expect(board.top).toHaveLength(100)
    expect(board.top.slice(0, 4).map((entry) => entry.player_id)).toEqual(['alice', 'bob', 'charlie', 'aaron'])
    expect(board.top[99]?.position).toBe(100)
    expect(board.me).toEqual({ player_id: 'p-099', points: '1.00', position: 104 })
    expect((await leaderboard('missing')).me).toEqual({ player_id: 'missing', points: '0.00', position: null })
    expect((await leaderboard('lost')).me).toEqual({ player_id: 'lost', points: '0.00', position: null })
    expect(await leaderboard()).not.toHaveProperty('me')
    const malformed = await response('bad,id')
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toEqual({
      http_code: 400,
      meta: {
        reason: 'VALIDATION_ERROR',
        validation_error: [{
          code: 'invalid_format', expected: '^[A-Za-z0-9._:-]{1,64}$', message: 'Malformed X-Player-Id', path: ['headers', 'X-Player-Id'],
        }],
      },
      payload: [],
      status: 'error',
    })
  })

  it('applies an audited resettlement once and ignores a known rollback ID', async () => {
    const betId = 'corrected'
    const original = settled({ betId, win: '1.130001' })
    const oldRollback = rollback(betId)
    const corrected = settled({ betId, win: '4.259812' })
    await send(original)
    await send(oldRollback)
    await send(original)
    expect(await withConfirmChannel(adminUrl, async (channel) => channel.get(PARKING_QUEUE, { noAck: false }))).toBe(false)
    await send(corrected)
    const caseId = await withConfirmChannel(adminUrl, async (channel) => {
      const message = await channel.get(PARKING_QUEUE, { noAck: false })
      if (message === false) throw new Error('Expected parked correction')
      expect(message.properties.headers?.['x-parking-reason']).toBe('payload_conflict')
      await publishConfirmed(channel, [{
        body: message.content, exchange: PARKING_EXCHANGE, options: message.properties, routingKey: message.fields.routingKey,
      }])

      return message.properties.headers?.['x-parking-case-id'] as unknown
    })
    expect((await leaderboard('player')).me?.points).toBe('0.00')
    const decision = { by: 'score-operator', caseId, note: 'Bets team confirmed B' }
    await cli.get(ParkingCommand).resettle(decision)
    await send(corrected, oldRollback)
    expect((await leaderboard('player')).me).toEqual({ player_id: 'player', points: '4.25', position: 1 })
    const score: unknown = await database.query(
      'SELECT points, last_rollback_at, rollback_message_ids FROM main.bet_scores WHERE bet_id = $1', [betId],
    )
    const audit: unknown = await database.query(
      'SELECT action, case_key, decided_by, message_id FROM main.parking_decisions WHERE bet_id = $1', [betId],
    )
    const revisions: unknown = await database.query(`
      SELECT revision, player_id, win_amount, currency, rate_used, points, decided_by, note, case_key
      FROM main.bet_score_revisions WHERE bet_id = $1 ORDER BY revision
    `, [betId])
    const revision = {
      case_key: caseId, currency: 'USD', decided_by: decision.by, note: decision.note, player_id: 'player', rate_used: '1.00000000',
    }
    expect(score).toEqual([{ last_rollback_at: new Date(later), points: '4259812', rollback_message_ids: [oldRollback.options.messageId] }])
    expect(audit).toEqual([{ action: 'resettle', case_key: caseId, decided_by: decision.by, message_id: 'bet.settled:corrected' }])
    expect(revisions).toEqual([
      { ...revision, points: '1130001', revision: 1, win_amount: '1.13000100' },
      { ...revision, points: '4259812', revision: 2, win_amount: '4.25981200' },
    ])
    await send(rollback(betId, { rolledBackAt: '2021-06-01T00:00:02.000Z' }))
    expect((await leaderboard('player')).me?.points).toBe('0.00')
    await send({ ...corrected, options: { ...corrected.options, headers: { 'x-resettle-request': true } } })
    const reinstatement = await withConfirmChannel(adminUrl, async (channel) => {
      const message = await channel.get(PARKING_QUEUE, { noAck: false })
      if (message === false) throw new Error('Expected explicit reinstatement request')
      expect(message.properties.headers?.['x-parking-reason']).toBe('payload_conflict')

      return message.properties.headers?.['x-parking-case-id'] as unknown
    })
    expect(reinstatement).not.toBe(caseId)
    await cli.get(ParkingCommand).resettle({ ...decision, caseId: reinstatement, note: 'Bets team confirmed reinstatement' })
    expect((await leaderboard('player')).me?.points).toBe('4.25')
  })

  it('reinstates a tombstone and deduplicates timestamp-free rollback IDs through later corrections', async () => {
    const betId = 'reinstated'
    const original: ConfirmedPublication = {
      body: Buffer.from(JSON.stringify({ betId, playerId: 'player' })),
      exchange: BETS_EXCHANGE,
      options: { messageId: randomUUID(), type: 'bet.rollback' },
      routingKey: 'bet.rollback',
    }
    const proposed = settled({ betId, win: '3' })
    await send(original)
    await send({ ...proposed, options: { ...proposed.options, headers: { 'x-resettle-request': true } } })
    const caseId = await parkingCaseId()
    await cli.get(ParkingCommand).resettle({ by: 'operator', caseId, note: 'Approved first settlement' })

    const distinct = { ...original, options: { ...original.options, messageId: randomUUID() } }
    await send(original)
    expect((await leaderboard('player')).me?.points).toBe('3.00')
    await send(distinct)
    expect((await leaderboard('player')).me?.points).toBe('0.00')

    await send({ ...proposed, options: { ...proposed.options, headers: { 'x-resettle-request': true } } })
    await cli.get(ParkingCommand).resettle({ by: 'operator', caseId: await parkingCaseId(), note: 'Approved reinstatement' })
    await send(original)
    expect((await leaderboard('player')).me?.points).toBe('3.00')

    const audit: unknown = await database.query('SELECT currency, win_amount FROM main.bet_score_revisions WHERE revision = 1 AND bet_id = $1', [betId])
    expect(audit).toEqual([{ currency: null, win_amount: null }])

    await send(rollback(betId))
    const staleRollback = await parkingCaseId('payload_conflict')
    expect((await leaderboard('player')).me?.points).toBe('3.00')
    await cli.get(ParkingCommand).discard({ caseId: staleRollback, note: 'Reviewed ambiguous rollback ordering' })
  })

  it('refuses an older parked correction after the bet changes and keeps it available for review', async () => {
    const betId = 'stale-proposal'
    await send(settled({ betId }))
    await send(settled({ betId, win: '2' }))
    const stale = await parkingCaseId()
    await send(rollback(betId))
    await expect(cli.get(ParkingCommand).resettle({ by: 'operator', caseId: stale, note: 'Reviewed before rollback' }))
      .rejects.toThrow('was parked at ledger revision 1; current revision is 2. Request a fresh correction for review.')
    expect(await parkingCaseId()).toBe(stale)
    expect((await leaderboard('player')).me?.points).toBe('0.00')
    await cli.get(ParkingCommand).discard({ caseId: stale, note: 'Superseded after rollback' })
  })

  it('redrives each selected delivery even when the bodies are identical', async () => {
    const event = rollback('redriven')
    const options = { ...event.options, headers: { 'x-parking-reason': 'invalid_payload', 'x-source': 'test' } }
    await withConfirmChannel(adminUrl, async (channel) => publishConfirmed(channel, [1, 2].map((timestamp) => ({
      ...event, exchange: PARKING_EXCHANGE, options: { ...options, messageId: randomUUID(), timestamp },
    }))))
    await cli.get(ParkingCommand).redrive({ reason: 'invalid_payload' })
    await expectDelivered(2)
    const stored: unknown = await database.query('SELECT cardinality(rollback_message_ids) AS deliveries FROM main.bet_scores WHERE bet_id = $1', ['redriven'])
    expect(stored).toEqual([{ deliveries: 2 }])
  })

  it('refuses to finalize while the live consumer has unacknowledged main-queue events', async () => {
    await database.transaction(async (manager) => {
      await manager.query('LOCK TABLE main.bet_scores IN SHARE MODE')
      await publish([settled({ betId: 'in-flight' })])
      await waitUntil(async () => (await brokerQueue(BET_EVENTS_QUEUE)).messages_unacknowledged > 0)
      await expect(cli.get(TournamentCommand).finalize({ by: 'prize-owner', note: 'Review incomplete' }))
        .rejects.toThrow('Finalization requires an empty queue: tournament.bet-events')
      expect((await leaderboard()).tournament.status).toBe('awaiting_review')
    })
    await expectDelivered(1)
  })

  it('publishes one frozen snapshot and records later changes to points and tie-breaks', async () => {
    await send(
      settled({ betId: 'winning-bet', win: '6.12' }),
      settled({ betId: 'tied-bet', playerId: 'opponent', time: later, win: '6.12' }),
    )
    await setTimeout(5000)
    await waitUntil(async () => {
      const main = await brokerQueue(BET_EVENTS_QUEUE)
      const parking = await brokerQueue(PARKING_QUEUE)

      return main.consumers > 0 && main.messages === 0 && main.messages_unacknowledged === 0 && parking.messages === 0
    })
    expect((await leaderboard()).tournament.status).toBe('awaiting_review')
    await cli.get(TournamentCommand).finalize({ by: 'prize-owner', note: 'Approved payout snapshot' })
    const frozen = await leaderboard('player')
    expect(frozen.tournament.status).toBe('final')
    expect(frozen.me).toEqual({ player_id: 'player', points: '6.12', position: 1 })

    const [finalized] = await database.query<{ finalized_at: Date, id: string, payload: TournamentFinalizedEvent }[]>(`
      SELECT outbox.id, outbox.payload, tournament.finalized_at
      FROM main.outbox_events AS outbox JOIN main.tournaments AS tournament ON tournament.id = outbox.payload ->> 'tournamentId'
      WHERE outbox.event_type = 'tournament.finalized'
    `)
    if (finalized === undefined) throw new Error('Expected the finalization outbox event')
    await waitUntil(async () => {
      const [stored] = await database.query<{ published: boolean }[]>(
        'SELECT published_at IS NOT NULL AS published FROM main.outbox_events WHERE id = $1', [finalized.id],
      )

      return stored?.published === true
    })
    expect(finalized.payload).toEqual({
      finalizedAt: expect.any(String) as unknown,
      finalizedBy: 'prize-owner',
      standingsCount: 2,
      top: [
        { playerId: 'player', points: '6.120000', position: 1 },
        { playerId: 'opponent', points: '6.120000', position: 2 },
      ],
      tournamentId,
    })
    expect(new Date(finalized.payload.finalizedAt)).toEqual(finalized.finalized_at)
    const delivered = await withConfirmChannel(adminUrl, async (channel) => {
      const first = await channel.get(prizeQueue, { noAck: true })
      const second = await channel.get(prizeQueue, { noAck: true })

      return { first, second }
    })
    expect(delivered.second).toBe(false)
    if (delivered.first === false) throw new Error('Expected tournament.finalized in the prize queue')
    expect(delivered.first.properties.messageId).toBe(finalized.id)
    expect(delivered.first.properties.type).toBe('tournament.finalized')

    await send(settled({ betId: 'winning-bet', time: '2021-06-01T00:00:02.000Z', win: '6.12' }))
    await cli.get(ParkingCommand).resettle({ by: 'operator', caseId: await parkingCaseId(), note: 'Settlement time confirmed' })
    const live: unknown = await database.query('SELECT player_id FROM main.player_scores ORDER BY points DESC, reached_at, player_id')
    expect(live).toEqual([{ player_id: 'opponent' }, { player_id: 'player' }])

    await send(rollback('winning-bet'))
    const laterBoard = await leaderboard('player')
    expect(laterBoard.top).toEqual(frozen.top)
    expect(laterBoard.me).toEqual(frozen.me)
    const adjustments: unknown = await database.query(`
      SELECT bet_id, player_id, delta_micro_points, frozen_position, source, reviewed_at
      FROM main.post_final_adjustments ORDER BY id
    `)
    expect(adjustments).toEqual([{
      bet_id: 'winning-bet', delta_micro_points: '0', frozen_position: 1, player_id: 'player',
      reviewed_at: null, source: 'parking:resettle',
    }, {
      bet_id: 'winning-bet', delta_micro_points: '-6120000', frozen_position: 1, player_id: 'player',
      reviewed_at: null, source: 'bet.rollback',
    }])
    const adjusted = await database.query<{ payload: StandingsAdjustedEvent }[]>(`
      SELECT payload FROM main.outbox_events WHERE event_type = 'tournament.standings_adjusted' ORDER BY sequence
    `)
    expect(adjusted.map(({ payload }) => payload)).toMatchObject([
      { betId: 'winning-bet', deltaPoints: '0.000000', frozenPosition: 1, source: 'parking:resettle', tournamentId },
      { betId: 'winning-bet', deltaPoints: '-6.120000', frozenPosition: 1, source: 'bet.rollback', tournamentId },
    ])
  })

  it('cancels with a bare task-schema rollback and ignores its replay after correction', async () => {
    const betId = 'bare-task-rollback'
    const original = settled({ betId, win: '2.50' })
    const bareRollback: ConfirmedPublication = { ...original, options: {}, routingKey: 'bet.rollback' }
    await send(original)
    expect((await leaderboard('player')).me?.points).toBe('2.50')

    await send(bareRollback)
    expect((await leaderboard('player')).me?.points).toBe('0.00')

    await send(settled({ betId, win: '4.00' }))
    await cli.get(ParkingCommand).resettle({ by: 'operator', caseId: await parkingCaseId(), note: 'Corrected award confirmed' })
    await send(bareRollback)
    expect((await leaderboard('player')).me?.points).toBe('4.00')
    expect(await withConfirmChannel(adminUrl, async (channel) => channel.get(PARKING_QUEUE, { noAck: false }))).toBe(false)
  })

  it('applies a rollback sent in the task event schema using the AMQP timestamp as its watermark', async () => {
    await send(settled({ betId: 'task-schema', win: '2.50' }))
    const sentAt = Math.floor(Date.parse('2021-06-01T00:05:00Z') / 1000)
    const taskRollback: ConfirmedPublication = {
      body: Buffer.from(JSON.stringify({ betId: 'task-schema', currency: 'USD', playerId: 'player', settledAt, stake: '2', winAmount: '2.50' })),
      exchange: BETS_EXCHANGE,
      options: { contentType: 'application/json', messageId: 'bet.rollback:task-schema', timestamp: sentAt, type: 'bet.rollback' },
      routingKey: 'bet.rollback',
    }
    await send(taskRollback, taskRollback)
    expect((await leaderboard('player')).me).toEqual({ player_id: 'player', points: '0.00', position: null })
    const stored: unknown = await database.query('SELECT status, last_rollback_at FROM main.bet_scores WHERE bet_id = $1', ['task-schema'])
    expect(stored).toEqual([{ last_rollback_at: new Date(sentAt * 1000), status: 'rolled_back' }])
  })

  it('answers 404 for an unknown tournament and 400 for a malformed tournament ID', async () => {
    const unknown = await response(undefined, 'no-such-cup')
    expect(unknown.status).toBe(404)
    expect(await unknown.json()).toEqual({ http_code: 404, meta: { reason: 'RESOURCE_DOES_NOT_EXIST' }, payload: [], status: 'error' })
    const malformed = await response(undefined, 'bad%20id')
    expect(malformed.status).toBe(400)
    expect(await malformed.json()).toMatchObject({ meta: { reason: 'VALIDATION_ERROR' } })
  })
})
