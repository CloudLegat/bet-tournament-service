import type { EntityManager } from 'typeorm'

import { Injectable } from '@nestjs/common'
import { Err, Ok, type Result } from 'oxide.ts'
import { DataSource, QueryFailedError } from 'typeorm'

import type { BetRollback, BetSettled } from '@/modules/tournament/application/dto/bet-event.dto'
import type { PayloadConflictError } from '@/modules/tournament/application/errors/payload-conflict.error'
import type { PlayerMismatchError } from '@/modules/tournament/application/errors/player-mismatch.error'
import type {
  BetScoreError,
  CorrectionDecision,
  LedgerChange,
  ResettlementError,
  ScoreLedgerUnitOfWorkPort,
  SettlementScore,
} from '@/modules/tournament/application/ports/score-ledger-unit-of-work.port'
import type { BetScoreStatus } from '@/modules/tournament/domain/bet-score'
import type { SettlementIntent, SettlementTerms } from '@/modules/tournament/domain/ledger-bet'

import { STANDINGS_ADJUSTED_EVENT, type StandingsAdjustedEvent } from '@/modules/tournament/application/dto/tournament-event.dto'
import { PointsOverflowError } from '@/modules/tournament/application/errors/points-overflow.error'
import { PriorSettlementRequiredError } from '@/modules/tournament/application/errors/prior-settlement-required.error'
import { StaleParkingCaseError } from '@/modules/tournament/application/errors/stale-parking-case.error'
import { BetScore } from '@/modules/tournament/domain/bet-score'
import { DecimalAmount } from '@/modules/tournament/domain/decimal-amount'
import { LedgerBet } from '@/modules/tournament/domain/ledger-bet'
import { Timestamp } from '@/modules/tournament/domain/timestamp'
import { DatabaseModule } from '@/platform/database/database.module'
import { TOURNAMENT_EVENTS_EXCHANGE } from '@/platform/messaging/rabbitmq/configs/rabbitmq-queue-options'

interface StoredBet {
  currency: string | null
  last_rollback_micros: string | null
  ledger_revision: number
  player_id: string
  rollback_message_ids: string[]
  settled_at_micros: string | null
  stake: string | null
  status: BetScoreStatus
  win_amount: string | null
}

interface PlayerRanking {
  points: string
  reached_at: string | null
}

type AdjustmentSource = StandingsAdjustedEvent['source']
interface BetKey { betId: string, tournamentId: string }

const settlementValues = (event: BetSettled): string[] =>
  [event.playerId, event.currency, event.stake.toString(), event.winAmount.toString(), event.settledAt.toISOString()]

const ledgerBetQuery = `
  SELECT player_id, status, ledger_revision, currency, stake, win_amount, rollback_message_ids,
    (extract(epoch FROM settled_at) * 1000000)::bigint::text AS settled_at_micros,
    (extract(epoch FROM last_rollback_at) * 1000000)::bigint::text AS last_rollback_micros
  FROM main.bet_scores WHERE tournament_id = $1 AND bet_id = $2
`

function storedAmount(value: string): DecimalAmount {
  const amount = DecimalAmount.parse(value)
  if (amount === undefined) throw new Error('Ledger contains an invalid settlement amount')

  return amount
}

function storedSettlement(row: StoredBet): SettlementTerms | undefined {
  if (row.settled_at_micros === null) return undefined
  if (row.currency === null || row.stake === null || row.win_amount === null) throw new Error('Ledger settlement is incomplete')

  return {
    currency: row.currency,
    settledAt: new Timestamp(BigInt(row.settled_at_micros)),
    stake: storedAmount(row.stake),
    winAmount: storedAmount(row.win_amount),
  }
}

const toLedgerBet = (row: StoredBet): LedgerBet =>
  new LedgerBet({
    lastRollbackAt: row.last_rollback_micros === null ? undefined : new Timestamp(BigInt(row.last_rollback_micros)),
    playerId: row.player_id,
    revision: row.ledger_revision,
    rollbackMessageIds: row.rollback_message_ids,
    settlement: storedSettlement(row),
    status: row.status,
  })

function pointsOverflow(error: unknown): Result<never, PointsOverflowError> {
  if (error instanceof QueryFailedError && Reflect.get(error.driverError, 'code') === '22003') return Err(new PointsOverflowError())

  throw error
}

@Injectable()
export class ScoreLedgerUnitOfWorkAdapter implements ScoreLedgerUnitOfWorkPort {
  public constructor(@DatabaseModule.InjectDataSource() private readonly dataSource: DataSource) {}

  public async currentRevision({ betId, tournamentId }: BetKey): Promise<number | null> {
    const [row] = await this.dataSource.query<{ ledger_revision: number }[]>(
      'SELECT ledger_revision FROM main.bet_scores WHERE tournament_id = $1 AND bet_id = $2', [tournamentId, betId],
    )

    return row?.ledger_revision ?? null
  }

  public async settle({ calculated, event, intent, tournamentId }: Parameters<ScoreLedgerUnitOfWorkPort['settle']>[0]): Promise<Result<LedgerChange, BetScoreError>> {
    const key = { betId: event.betId, tournamentId }

    try {
      return await this.dataSource.transaction('READ COMMITTED', async (manager) => {
        if (calculated.isErr()) {
          const existing = await this.redelivery(manager, { event, intent, key })

          return LedgerBet.settlementAfterCalculationFailure(calculated.unwrapErr(), existing)
        }

        return this.insertSettlement(manager, { event, intent, key, ...calculated.unwrap() })
      })
    } catch (error) {
      return pointsOverflow(error)
    }
  }

  public async rollback({ event, messageId, tournamentId }: Parameters<ScoreLedgerUnitOfWorkPort['rollback']>[0]): Promise<Result<LedgerChange, BetScoreError>> {
    const key = { betId: event.betId, tournamentId }

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const [bet] = await manager.query<{ points: string }[]>(`
        INSERT INTO main.bet_scores (tournament_id, bet_id, player_id, status, rolled_back_at, last_rollback_at, rollback_message_ids)
        VALUES ($1, $2, $3, $4, $5, $5, ARRAY[$6::text])
        ON CONFLICT (tournament_id, bet_id) DO UPDATE
        SET status = EXCLUDED.status,
          rolled_back_at = COALESCE(bet_scores.rolled_back_at, EXCLUDED.rolled_back_at),
          last_rollback_at = EXCLUDED.last_rollback_at,
          rollback_message_ids = bet_scores.rollback_message_ids || EXCLUDED.rollback_message_ids,
          ledger_revision = bet_scores.ledger_revision + 1,
          updated_at = now()
        WHERE bet_scores.player_id = EXCLUDED.player_id
          AND NOT ($6::text = ANY(bet_scores.rollback_message_ids))
          AND (bet_scores.last_rollback_at IS NULL OR bet_scores.last_rollback_at <= EXCLUDED.last_rollback_at)
        RETURNING points::text
      `, [tournamentId, event.betId, event.playerId, BetScore.tombstone().status, event.rolledBackAt.toISOString(), messageId])
      if (bet === undefined) return this.rejectedRollback(manager, { event, key, messageId })

      if (BigInt(bet.points) > 0n) await this.refreshRanking(manager, { key, playerId: event.playerId, source: 'bet.rollback' })

      return Ok('applied')
    })
  }

  public async resettle({ calculated, decision, event, intent, tournamentId }: Parameters<ScoreLedgerUnitOfWorkPort['resettle']>[0]): Promise<Result<LedgerChange, ResettlementError>> {
    if (calculated.isErr()) return Err(calculated.unwrapErr())
    const settlement = calculated.unwrap()
    const key = { betId: event.betId, tournamentId }

    try {
      return await this.dataSource.transaction('READ COMMITTED', async (manager) => {
        await manager.query('LOCK TABLE main.bet_scores IN ROW EXCLUSIVE MODE')
        const [row] = await manager.query<StoredBet[]>(`${ledgerBetQuery} FOR UPDATE`, [tournamentId, event.betId])
        if (row === undefined) return Err(new PriorSettlementRequiredError())
        const eligibility = toLedgerBet(row).assertCanResettle({
          intent, parkedRevision: decision.parkedRevision, playerId: event.playerId,
        })
        if (eligibility.isErr()) return Err(eligibility.unwrapErr())
        if (eligibility.unwrap() === 'stale') {
          return this.checkStaleCase(manager, { decision, revision: row.ledger_revision, tournamentId })
        }

        if (!await this.recordResettlementDecision(manager, { decision, key })) return Ok('noop')

        return this.applyCorrection(manager, { ...settlement, decision, event, key })
      })
    } catch (error) {
      return pointsOverflow(error)
    }
  }

  private async checkStaleCase(manager: EntityManager, { decision, revision, tournamentId }: {
    decision: CorrectionDecision
    revision: number
    tournamentId: string
  }): Promise<Result<LedgerChange, ResettlementError>> {
    const [handled] = await manager.query<{ id: string }[]>(
      'SELECT id FROM main.parking_decisions WHERE tournament_id = $1 AND case_key = $2',
      [tournamentId, decision.caseKey],
    )

    return handled === undefined ? Err(new StaleParkingCaseError(decision.caseKey, decision.parkedRevision, revision)) : Ok('noop')
  }

  private async insertSettlement(manager: EntityManager, { event, intent, key, rate, score }: SettlementScore & {
    event: BetSettled
    intent: SettlementIntent
    key: BetKey
  }): Promise<Result<LedgerChange, BetScoreError>> {
    const [inserted] = await manager.query<{ status: BetScoreStatus }[]>(`
      INSERT INTO main.bet_scores (tournament_id, bet_id, player_id, currency, stake, win_amount, settled_at, status, rate_used, points)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (tournament_id, bet_id) DO NOTHING
      RETURNING status
    `, [key.tournamentId, key.betId, ...settlementValues(event), score.status, rate?.toString() ?? null, score.points.micro.toString()])

    if (inserted === undefined) return this.conflictingSettlement(manager, { event, intent, key })
    if (score.points.micro > 0n) {
      await this.creditPlayer(manager, { event, points: score.points.micro, tournamentId: key.tournamentId })
      await this.recordPostFinalAdjustment(manager, { ...key, delta: score.points.micro, playerId: event.playerId, source: 'bet.settled' })
    }

    return Ok(inserted.status === 'settled' ? 'applied' : 'ignored')
  }

  private async conflictingSettlement(manager: EntityManager, request: {
    event: BetSettled
    intent: SettlementIntent
    key: BetKey
  }): Promise<Result<LedgerChange, BetScoreError>> {
    const existing = await this.redelivery(manager, request)
    if (existing === undefined) throw new Error('Conflicting bet disappeared')

    return existing
  }

  private async redelivery(manager: EntityManager, { event, intent, key }: {
    event: BetSettled
    intent: SettlementIntent
    key: BetKey
  }): Promise<Result<'noop', PayloadConflictError | PlayerMismatchError> | undefined> {
    const [row] = await manager.query<StoredBet[]>(ledgerBetQuery, [key.tournamentId, key.betId])

    return row === undefined ? undefined : toLedgerBet(row).assertRedeliveryIsNoop(event, intent)
  }

  private async rejectedRollback(manager: EntityManager, { event, key, messageId }: {
    event: BetRollback
    key: BetKey
    messageId: string
  }): Promise<Result<LedgerChange, BetScoreError>> {
    const [row] = await manager.query<StoredBet[]>(ledgerBetQuery, [key.tournamentId, key.betId])
    if (row === undefined) throw new Error('Conflicting bet disappeared')

    return toLedgerBet(row).rollbackOutcome({ messageId, playerId: event.playerId, rolledBackAt: event.rolledBackAt })
  }

  private async recordResettlementDecision(manager: EntityManager, { decision, key }: { decision: CorrectionDecision, key: BetKey }): Promise<boolean> {
    const audit = await manager.query<{ id: string }[]>(`
      INSERT INTO main.parking_decisions (tournament_id, bet_id, message_id, reason, action, note, decided_by, case_key)
      VALUES ($1, $2, $3, 'payload_conflict', 'resettle', $4, $5, $6)
      ON CONFLICT (tournament_id, case_key) DO NOTHING RETURNING id
    `, [key.tournamentId, key.betId, decision.messageId ?? null, decision.note, decision.by, decision.caseKey])

    return audit.length > 0
  }

  private async applyCorrection(manager: EntityManager, { decision, event, key, rate, score }: SettlementScore & {
    decision: CorrectionDecision
    event: BetSettled
    key: BetKey
  }): Promise<Result<LedgerChange, ResettlementError>> {
    await this.recordRevision(manager, { decision, key })
    await manager.query(`
      UPDATE main.bet_scores
      SET player_id = $3, currency = $4, stake = $5, win_amount = $6, settled_at = $7,
          status = $8, rate_used = $9, points = $10, rolled_back_at = NULL,
          ledger_revision = ledger_revision + 1, updated_at = now()
      WHERE tournament_id = $1 AND bet_id = $2
    `, [key.tournamentId, key.betId, ...settlementValues(event), score.status, rate?.toString() ?? null, score.points.micro.toString()])
    await this.recordRevision(manager, { decision, key })
    await this.refreshRanking(manager, { key, playerId: event.playerId, source: 'parking:resettle' })

    return Ok(score.status === 'settled' ? 'applied' : 'ignored')
  }

  private async recordRevision(manager: EntityManager, { decision, key }: { decision: CorrectionDecision, key: BetKey }): Promise<void> {
    await manager.query(`
      INSERT INTO main.bet_score_revisions
        (tournament_id, bet_id, revision, player_id, win_amount, currency, rate_used, points, decided_by, note, case_key)
      SELECT tournament_id, bet_id,
        (SELECT COALESCE(max(revision), 0) + 1 FROM main.bet_score_revisions WHERE tournament_id = $1 AND bet_id = $2),
        player_id, win_amount, currency, rate_used, points, $3, $4, $5
      FROM main.bet_scores WHERE tournament_id = $1 AND bet_id = $2
    `, [key.tournamentId, key.betId, decision.by, decision.note, decision.caseKey])
  }

  private async creditPlayer(manager: EntityManager, { event, points, tournamentId }: { event: BetSettled, points: bigint, tournamentId: string }): Promise<void> {
    await manager.query(`
      INSERT INTO main.player_scores (tournament_id, player_id, points, reached_at)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (tournament_id, player_id) DO UPDATE
      SET points = player_scores.points + EXCLUDED.points,
          reached_at = GREATEST(player_scores.reached_at, EXCLUDED.reached_at),
          updated_at = now()
    `, [tournamentId, event.playerId, points.toString(), event.settledAt.toISOString()])
  }

  private async refreshRanking(manager: EntityManager, { key, playerId, source }: {
    key: BetKey
    playerId: string
    source: AdjustmentSource
  }): Promise<void> {
    const params = [key.tournamentId, playerId]
    await manager.query(`
      INSERT INTO main.player_scores (tournament_id, player_id, points) VALUES ($1, $2, 0) ON CONFLICT DO NOTHING
    `, params)
    const [before] = await manager.query<PlayerRanking[]>(`
      SELECT points::text, reached_at::text FROM main.player_scores WHERE tournament_id = $1 AND player_id = $2 FOR UPDATE
    `, params)
    const [after] = await manager.query<PlayerRanking[]>(`
      WITH updated AS (
        UPDATE main.player_scores
        SET (points, reached_at) = (
          SELECT COALESCE(sum(points), 0)::bigint, max(settled_at)
          FROM main.bet_scores
          WHERE tournament_id = $1 AND player_id = $2 AND status = 'settled' AND points > 0
        ), updated_at = now()
        WHERE tournament_id = $1 AND player_id = $2
        RETURNING points::text, reached_at::text
      )
      SELECT * FROM updated
    `, params)
    if (before === undefined || after === undefined) throw new Error('Player score disappeared')
    const delta = BigInt(after.points) - BigInt(before.points)
    if (delta !== 0n || before.reached_at !== after.reached_at) {
      await this.recordPostFinalAdjustment(manager, { ...key, delta, playerId, source })
    }
  }

  private async recordPostFinalAdjustment(manager: EntityManager, { betId, delta, playerId, source, tournamentId }: BetKey & {
    delta: bigint
    playerId: string
    source: AdjustmentSource
  }): Promise<void> {
    const [finalized] = await manager.query<{ id: string }[]>(
      "SELECT id FROM main.tournaments WHERE id = $1 AND status = 'final'", [tournamentId],
    )
    if (finalized === undefined) return
    await manager.query('LOCK TABLE main.outbox_events IN SHARE ROW EXCLUSIVE MODE')
    const [adjustment] = await manager.query<{
      applied_at: string
      delta_points: string
      frozen_position: number | null
      id: string
    }[]>(`
      INSERT INTO main.post_final_adjustments (tournament_id, bet_id, player_id, delta_micro_points, frozen_position, source)
      SELECT tournament.id, $2, $3, $4, standing.position, $5
      FROM main.tournaments AS tournament
      LEFT JOIN main.final_standings AS standing ON standing.tournament_id = tournament.id AND standing.player_id = $3
      WHERE tournament.id = $1 AND tournament.status = 'final'
      RETURNING id::text, to_jsonb(applied_at) #>> '{}' AS applied_at, frozen_position,
        (delta_micro_points::numeric / 1000000)::numeric(30,6)::text AS delta_points
    `, [tournamentId, betId, playerId, delta.toString(), source])
    if (adjustment === undefined) throw new Error('Post-final adjustment was not recorded')
    const payload: StandingsAdjustedEvent = {
      adjustmentId: adjustment.id,
      appliedAt: adjustment.applied_at,
      betId,
      deltaPoints: adjustment.delta_points,
      frozenPosition: adjustment.frozen_position,
      playerId,
      source,
      tournamentId,
    }
    await manager.query(
      'INSERT INTO main.outbox_events (event_type, exchange_name, payload) VALUES ($1, $2, $3::jsonb)',
      [STANDINGS_ADJUSTED_EVENT, TOURNAMENT_EVENTS_EXCHANGE, JSON.stringify(payload)],
    )
  }
}
