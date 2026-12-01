import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreatePostFinalAdjustmentsTable1000000000007 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "main"."post_final_adjustments_open_indx"')
    await queryRunner.query('DROP TABLE "main"."post_final_adjustments"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."post_final_adjustments" (
        "id" bigint GENERATED ALWAYS AS IDENTITY,
        "applied_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "bet_id" character varying(64) NOT NULL,
        "delta_micro_points" bigint NOT NULL,
        "frozen_position" integer,
        "player_id" character varying(64) NOT NULL,
        "review_note" text,
        "reviewed_at" timestamptz,
        "reviewed_by" character varying(128),
        "source" character varying(32) NOT NULL,
        "tournament_id" character varying(64) NOT NULL,
        CONSTRAINT "post_final_adjustments_id_pk" PRIMARY KEY ("id"),
        CONSTRAINT "post_final_adjustments_bet_scores_fk"
          FOREIGN KEY ("tournament_id", "bet_id") REFERENCES "main"."bet_scores" ("tournament_id", "bet_id")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "post_final_adjustments_source_ck" CHECK ("source" IN ('bet.settled', 'bet.rollback', 'parking:resettle')),
        CONSTRAINT "post_final_adjustments_review_ck" CHECK (
          ("reviewed_at" IS NULL AND "reviewed_by" IS NULL AND "review_note" IS NULL)
          OR ("reviewed_at" IS NOT NULL AND nullif(trim("reviewed_by"), '') IS NOT NULL AND nullif(trim("review_note"), '') IS NOT NULL)
        )
      )
    `)
    await queryRunner.query(`
      CREATE INDEX "post_final_adjustments_open_indx"
        ON "main"."post_final_adjustments" ("tournament_id", "id")
        WHERE "reviewed_at" IS NULL
    `)
    await queryRunner.query('GRANT SELECT, INSERT ON main.post_final_adjustments TO tournament_consumer')
    await queryRunner.query('GRANT SELECT, INSERT, UPDATE ON main.post_final_adjustments TO tournament_cli')
  }
}
