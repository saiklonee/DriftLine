-- Creates the two database logins Driftline uses.
-- Run once by the Postgres admin, before the first migration.
-- For your own machine and the GitHub checks only: these passwords are public.
-- The live database gets its own logins from create-live-logins.ts.

-- NOSUPERUSER and NOBYPASSRLS are the defaults. They are written out because
-- everything depends on them: a superuser ignores every row-level security policy.

-- Owns the tables and runs migrations. The running app never uses it.
-- CREATEDB lets the tests build their own database, driftline_test.
CREATE ROLE driftline_owner LOGIN PASSWORD 'driftline_owner_dev' NOSUPERUSER NOBYPASSRLS CREATEDB;

-- Used by the running app. It gets only the rights the migrations give it.
CREATE ROLE driftline_app LOGIN PASSWORD 'driftline_app_dev' NOSUPERUSER NOBYPASSRLS;

-- Lets driftline_owner create tables in this database.
ALTER DATABASE driftline OWNER TO driftline_owner;

-- pgvector, for the search by meaning. Only an admin may add it. In template1 as well,
-- because every new database is a copy of that one: the tests build their own.
CREATE EXTENSION IF NOT EXISTS vector;
\connect template1
CREATE EXTENSION IF NOT EXISTS vector;
