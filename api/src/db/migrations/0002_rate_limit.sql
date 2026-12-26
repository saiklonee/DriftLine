CREATE TABLE "rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
-- Like the other login tables: full use for the app, and no policies, because
-- these rows belong to an internet address and not to a workspace.
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limit TO driftline_app;
