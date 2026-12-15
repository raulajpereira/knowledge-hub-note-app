-- Alocações › Mês: the person's country (its working days: PT, AO, MZ, …),
-- the project's type (Projeto, Upgrade, Suporte, Interno, Formação, Geral)
-- and logo (in the private bucket, like the people's photos). The working
-- days of each country and month are computed (weekends and national
-- holidays) and can be corrected by hand in the Management settings.
-- Idempotent; nothing existing is changed (new columns with defaults).
ALTER TABLE "mg_people" ADD COLUMN IF NOT EXISTS "country" text DEFAULT 'PT' NOT NULL;--> statement-breakpoint
ALTER TABLE "mg_projects" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'PROJ' NOT NULL;--> statement-breakpoint
ALTER TABLE "mg_projects" ADD COLUMN IF NOT EXISTS "logo_key" text;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mg_people_country_chk') THEN
    ALTER TABLE "mg_people" ADD CONSTRAINT "mg_people_country_chk" CHECK ("country" ~ '^[A-Z]{2}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mg_projects_kind_chk') THEN
    ALTER TABLE "mg_projects" ADD CONSTRAINT "mg_projects_kind_chk" CHECK ("kind" in ('PROJ','UPG','SUP','INT','FORM','GERAL'));
  END IF;
END $$;--> statement-breakpoint
-- the storage sweep keeps the projects' logos
CREATE OR REPLACE FUNCTION kh_storage_keys() RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT storage_key FROM note_attachments
  UNION ALL SELECT storage_key FROM meeting_attachments
  UNION ALL SELECT storage_key FROM voice_notes
  UNION ALL SELECT file_key FROM emails
  UNION ALL SELECT storage_key FROM email_attachments
  UNION ALL SELECT storage_key FROM whiteboard_images
  UNION ALL SELECT storage_key FROM user_assets
  UNION ALL SELECT storage_key FROM drive_files
  UNION ALL SELECT photo_key FROM mg_people WHERE photo_key IS NOT NULL
  UNION ALL SELECT logo_key FROM mg_projects WHERE logo_key IS NOT NULL
  UNION ALL SELECT storage_key FROM sap_fn_evidence
  UNION ALL SELECT storage_key FROM ticket_attachments
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION kh_storage_keys() FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION kh_storage_keys() TO kh_app;
