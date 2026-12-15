-- Alocações › Mês: the projects created there are "simple" (name, description,
-- manager, logo, type) and live apart from the full projects (Projetos has a
-- tab for them). The ones already created there are recognised by how that
-- dialog makes them: no client, no budget, no phases or modules, from the 1st
-- of a month to the 31st of December, since this feature (15 Dec 2026).
-- Idempotent; only that flag is set, nothing else changes or is deleted.
ALTER TABLE "mg_projects" ADD COLUMN IF NOT EXISTS "simple" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "mg_projects" SET "simple" = true
 WHERE "simple" = false
   AND "created_at" >= '2026-12-15'
   AND "client_id" IS NULL
   AND "budget" = 0
   AND "phases" = '[]'::jsonb
   AND coalesce(array_length("modules", 1), 0) = 0
   AND extract(day from "from_date") = 1
   AND to_char("to_date", 'MM-DD') = '12-31';
