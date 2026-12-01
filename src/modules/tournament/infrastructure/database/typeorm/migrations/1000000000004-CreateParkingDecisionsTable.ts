import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateParkingDecisionsTable1000000000004 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "main"."parking_decisions_tournament_id_case_key_uk"')
    await queryRunner.query('DROP TABLE "main"."parking_decisions"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."parking_decisions" (
        "id" bigint GENERATED ALWAYS AS IDENTITY,
        "action" character varying(16) NOT NULL,
        "bet_id" character varying(64),
        "case_key" character varying(64) NOT NULL,
        "decided_at" timestamptz NOT NULL DEFAULT now(),
        "decided_by" character varying(128),
        "message_id" text,
        "note" text NOT NULL,
        "reason" character varying(32) NOT NULL,
        "tournament_id" character varying(64) NOT NULL,
        CONSTRAINT "parking_decisions_id_pk" PRIMARY KEY ("id"),
        CONSTRAINT "parking_decisions_tournament_id_tournaments_id_fk"
          FOREIGN KEY ("tournament_id") REFERENCES "main"."tournaments" ("id")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "parking_decisions_action_ck" CHECK ("action" IN ('discard', 'resettle')),
        CONSTRAINT "parking_decisions_note_ck" CHECK (length(trim("note")) > 0)
      )
    `)
    await queryRunner.query(
      'CREATE UNIQUE INDEX "parking_decisions_tournament_id_case_key_uk" ON "main"."parking_decisions" ("tournament_id", "case_key")',
    )
    await queryRunner.query('GRANT SELECT, INSERT ON main.parking_decisions TO tournament_cli')
  }
}
