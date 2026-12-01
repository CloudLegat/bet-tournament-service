import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateOutboxEventsTable1000000000008 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "main"."outbox_events_pending_sequence_indx"')
    await queryRunner.query('DROP TABLE "main"."outbox_events"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."outbox_events" (
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "event_type" character varying(100) NOT NULL,
        "exchange_name" character varying(255) NOT NULL,
        "payload" jsonb NOT NULL,
        "published_at" timestamptz,
        "sequence" bigint GENERATED ALWAYS AS IDENTITY,
        CONSTRAINT "outbox_events_id_pk" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(
      'CREATE INDEX "outbox_events_pending_sequence_indx" ON "main"."outbox_events" ("sequence") WHERE "published_at" IS NULL',
    )
    await queryRunner.query('GRANT SELECT, INSERT, UPDATE ON main.outbox_events TO tournament_consumer, tournament_cli')
  }
}
