-- Alocações › Mês: a project can be created there with only a name, a
-- description, a manager and a logo. The manager is a person of Recursos or a
-- name typed by hand (someone outside the team). Idempotent; nothing existing
-- is changed (new columns with defaults).
ALTER TABLE "mg_projects" ADD COLUMN IF NOT EXISTS "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "mg_projects" ADD COLUMN IF NOT EXISTS "manager_name" text DEFAULT '' NOT NULL;
