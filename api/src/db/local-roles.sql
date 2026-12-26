-- Creates the two database logins Driftline uses.
-- Run once by the Postgres admin, before the first migration.
-- For your own machine and the GitHub checks only: these passwords are public.
-- The live database gets its own logins and real passwords in build step 4.

-- NOSUPERUSER and NOBYPASSRLS are the defaults. They are written out because
-- everything depends on them: a superuser ignores every row-level security policy.

-- Owns the tables and runs migrations. The running app never uses it.
-- CREATEDB lets the tests build their own database, driftline_test.
CREATE ROLE driftline_owner LOGIN PASSWORD 'driftline_owner_dev' NOSUPERUSER NOBYPASSRLS CREATEDB;

-- Used by the running app. It gets only the rights the migrations give it.
CREATE ROLE driftline_app LOGIN PASSWORD 'driftline_app_dev' NOSUPERUSER NOBYPASSRLS;

-- Lets driftline_owner create tables in this database.
ALTER DATABASE driftline OWNER TO driftline_owner;
