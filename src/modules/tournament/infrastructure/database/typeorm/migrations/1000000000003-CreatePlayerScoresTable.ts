import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreatePlayerScoresTable1000000000003 implements MigrationInterface {
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "main"."player_scores_leaderboard_indx"')
    await queryRunner.query('DROP TABLE "main"."player_scores"')
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "main"."player_scores" (
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "player_id" character varying(64) NOT NULL,
        "points" bigint NOT NULL,
        "reached_at" timestamptz,
        "tournament_id" character varying(64) NOT NULL,
        CONSTRAINT "player_scores_tournament_id_player_id_pk" PRIMARY KEY ("tournament_id", "player_id"),
        CONSTRAINT "player_scores_tournament_id_tournaments_id_fk"
          FOREIGN KEY ("tournament_id") REFERENCES "main"."tournaments" ("id")
          ON UPDATE NO ACTION ON DELETE RESTRICT,
        CONSTRAINT "player_scores_points_ck" CHECK ("points" >= 0 AND ("points" > 0) = ("reached_at" IS NOT NULL))
      )
    `)
    await queryRunner.query(`
      CREATE INDEX "player_scores_leaderboard_indx"
        ON "main"."player_scores" ("tournament_id", "points" DESC, "reached_at" ASC, "player_id" ASC)
        WHERE "points" > 0
    `)
    await queryRunner.query('GRANT SELECT ON main.player_scores TO tournament_web')
    await queryRunner.query('GRANT SELECT, INSERT, UPDATE ON main.player_scores TO tournament_consumer, tournament_cli')
  }
}
