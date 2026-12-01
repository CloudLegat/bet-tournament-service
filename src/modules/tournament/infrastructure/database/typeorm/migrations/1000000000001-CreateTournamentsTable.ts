import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateTournamentsTable1000000000001 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "main"."tournaments"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."tournaments" (
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "id" character varying(64) NOT NULL,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "ends_at" timestamptz NOT NULL,
        "finalization_note" text,
        "finalized_at" timestamptz,
        "finalized_by" character varying(128),
        "grace_seconds" integer NOT NULL,
        "name" character varying(255) NOT NULL,
        "rates" jsonb NOT NULL,
        "starts_at" timestamptz NOT NULL,
        "status" character varying(16) NOT NULL,
        CONSTRAINT "tournaments_id_pk" PRIMARY KEY ("id"),
        CONSTRAINT "tournaments_window_ck" CHECK ("ends_at" > "starts_at"),
        CONSTRAINT "tournaments_grace_seconds_ck" CHECK ("grace_seconds" >= 0),
        CONSTRAINT "tournaments_rates_ck" CHECK (jsonb_typeof("rates") = 'object' AND "rates" ? 'USD'),
        CONSTRAINT "tournaments_status_ck" CHECK ("status" IN ('active', 'final')),
        CONSTRAINT "tournaments_finalization_ck" CHECK (
          ("status" = 'final') = ("finalized_at" IS NOT NULL AND "finalized_by" IS NOT NULL AND "finalization_note" IS NOT NULL)
        )
      )
    `)
    await queryRunner.query('GRANT SELECT ON main.tournaments TO tournament_web, tournament_consumer')
    await queryRunner.query('GRANT SELECT, INSERT, UPDATE ON main.tournaments TO tournament_cli')
  }
}
