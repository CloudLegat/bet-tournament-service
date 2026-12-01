import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateBetScoreRevisionsTable1000000000006 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "main"."bet_score_revisions"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."bet_score_revisions" (
        "created_at" timestamptz NOT NULL DEFAULT clock_timestamp(),
        "bet_id" character varying(64) NOT NULL,
        "case_key" character varying(64) NOT NULL,
        "currency" character varying(10),
        "decided_by" character varying(128) NOT NULL,
        "note" text NOT NULL,
        "player_id" character varying(64) NOT NULL,
        "points" bigint NOT NULL,
        "rate_used" numeric(30,8),
        "revision" integer NOT NULL,
        "tournament_id" character varying(64) NOT NULL,
        "win_amount" numeric(30,8),
        CONSTRAINT "bet_score_revisions_tournament_id_bet_id_revision_pk" PRIMARY KEY ("tournament_id", "bet_id", "revision"),
        CONSTRAINT "bet_score_revisions_bet_scores_fk"
          FOREIGN KEY ("tournament_id", "bet_id") REFERENCES "main"."bet_scores" ("tournament_id", "bet_id")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "bet_score_revisions_parking_decisions_fk"
          FOREIGN KEY ("tournament_id", "case_key") REFERENCES "main"."parking_decisions" ("tournament_id", "case_key")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "bet_score_revisions_revision_ck" CHECK ("revision" > 0)
      )
    `)
    await queryRunner.query('GRANT SELECT, INSERT ON main.bet_score_revisions TO tournament_cli')
  }
}
