import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateBetScoresTable1000000000002 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "main"."bet_scores_active_player_indx"')
    await queryRunner.query('DROP TABLE "main"."bet_scores"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."bet_scores" (
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "bet_id" character varying(64) NOT NULL,
        "currency" character varying(10),
        "last_rollback_at" timestamptz,
        "ledger_revision" integer NOT NULL DEFAULT 1,
        "player_id" character varying(64) NOT NULL,
        "points" bigint NOT NULL DEFAULT 0,
        "rate_used" numeric(30,8),
        "rolled_back_at" timestamptz,
        "rollback_message_ids" text[] NOT NULL DEFAULT '{}',
        "settled_at" timestamptz,
        "stake" numeric(30,8),
        "status" character varying(32) NOT NULL,
        "tournament_id" character varying(64) NOT NULL,
        "win_amount" numeric(30,8),
        CONSTRAINT "bet_scores_tournament_id_bet_id_pk" PRIMARY KEY ("tournament_id", "bet_id"),
        CONSTRAINT "bet_scores_tournament_id_tournaments_id_fk"
          FOREIGN KEY ("tournament_id") REFERENCES "main"."tournaments" ("id")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "bet_scores_status_ck" CHECK ("status" IN ('settled', 'rolled_back', 'ignored_out_of_window')),
        CONSTRAINT "bet_scores_amounts_ck" CHECK ("stake" >= 0 AND "win_amount" >= 0 AND "rate_used" > 0),
        CONSTRAINT "bet_scores_points_ck" CHECK ("points" >= 0 AND ("status" <> 'ignored_out_of_window' OR "points" = 0)),
        CONSTRAINT "bet_scores_rollback_ck" CHECK (
          ("status" = 'rolled_back') = ("rolled_back_at" IS NOT NULL)
          AND ("rolled_back_at" IS NULL OR "last_rollback_at" >= "rolled_back_at")
        ),
        CONSTRAINT "bet_scores_settlement_shape_ck" CHECK (
          ("settled_at" IS NOT NULL AND "currency" IS NOT NULL AND "stake" IS NOT NULL AND "win_amount" IS NOT NULL
            AND ("rate_used" IS NOT NULL OR ("points" = 0 AND "status" IN ('ignored_out_of_window', 'rolled_back'))))
          OR ("status" = 'rolled_back' AND "points" = 0 AND "settled_at" IS NULL
            AND "currency" IS NULL AND "stake" IS NULL AND "win_amount" IS NULL AND "rate_used" IS NULL)
        )
      )
    `)
    await queryRunner.query(
      `CREATE INDEX "bet_scores_active_player_indx"
        ON "main"."bet_scores" ("tournament_id", "player_id") INCLUDE ("points", "settled_at")
        WHERE "status" = 'settled' AND "points" > 0`,
    )
    await queryRunner.query('GRANT SELECT, INSERT, UPDATE ON main.bet_scores TO tournament_consumer, tournament_cli')
  }
}
