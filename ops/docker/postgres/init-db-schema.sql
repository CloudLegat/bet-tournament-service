CREATE ROLE tournament_owner LOGIN PASSWORD 'owner-local';
CREATE ROLE tournament_web LOGIN PASSWORD 'web-local';
CREATE ROLE tournament_consumer LOGIN PASSWORD 'consumer-local';
CREATE ROLE tournament_cli LOGIN PASSWORD 'cli-local';

ALTER DATABASE tournament OWNER TO tournament_owner;
REVOKE ALL ON DATABASE tournament FROM PUBLIC;
GRANT CONNECT ON DATABASE tournament TO tournament_web, tournament_consumer, tournament_cli;

CREATE SCHEMA main AUTHORIZATION tournament_owner;
GRANT USAGE ON SCHEMA main TO tournament_web, tournament_consumer, tournament_cli;

ALTER ROLE postgres NOLOGIN PASSWORD NULL;
