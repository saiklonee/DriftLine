import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// npm runs this from the api folder, so .env is one level up.
// GitHub has no .env file: it sets the variables itself.
if (existsSync('../.env')) process.loadEnvFile('../.env');

// Use `generate` and `migrate`, never `drizzle-kit push`: push skips our SQL
// migrations, so the tables would have no row-level security.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/db/auth-schema.ts', './src/db/schema.ts'],
  out: './src/db/migrations',
  // The owner login, not the app login: migrations create and change tables.
  dbCredentials: { url: process.env.MIGRATION_DATABASE_URL ?? '' },
});
