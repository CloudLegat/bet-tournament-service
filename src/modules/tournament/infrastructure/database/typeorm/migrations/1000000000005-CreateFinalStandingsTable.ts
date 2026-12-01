import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateFinalStandingsTable1000000000005 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "main"."final_standings_tournament_id_player_id_uk"')
    await queryRunner.query('DROP TABLE "main"."final_standings"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."final_standings" (
        "player_id" character varying(64) NOT NULL,
        "points" bigint NOT NULL,
        "position" integer NOT NULL,
        "tournament_id" character varying(64) NOT NULL,
        CONSTRAINT "final_standings_tournament_id_position_pk" PRIMARY KEY ("tournament_id", "position"),
        CONSTRAINT "final_standings_tournament_id_tournaments_id_fk"
          FOREIGN KEY ("tournament_id") REFERENCES "main"."tournaments" ("id")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "final_standings_points_ck" CHECK ("points" > 0),
        CONSTRAINT "final_standings_position_ck" CHECK ("position" > 0)
      )
    `)
    await queryRunner.query(
      'CREATE UNIQUE INDEX "final_standings_tournament_id_player_id_uk" ON "main"."final_standings" ("tournament_id", "player_id")',
    )
    await queryRunner.query('GRANT SELECT ON main.final_standings TO tournament_web, tournament_consumer')
    await queryRunner.query('GRANT SELECT, INSERT ON main.final_standings TO tournament_cli')
  }
}
