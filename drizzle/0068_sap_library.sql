-- Biblioteca SAP: certifications, study programmes, official guides and the
-- openly licensed SAP documentation (SAP-docs on GitHub, CC BY 4.0; CAP docs,
-- Apache-2.0) for SuccessFactors, HCM and BTP.
--   * sap_lib_items / sap_lib_vectors / sap_lib_sources: reference data, the
--     same for every tenant (like plans and modules): no tenant, no RLS. Filled
--     by the worker only; a source item that disappears is marked gone_at and
--     hidden, never deleted (the team's notes keep pointing at it).
--   * sap_lib_progress: each person's lessons done (RLS: the owner).
--   * sap_lib_posts: the team's notes and practice questions (RLS: the tenant).
-- A new module "saplib" in the SAP group, on in the SAP and ULTRA plans (other
-- plans and CUSTOM tenants: through the console). Idempotent; nothing existing
-- is changed or deleted.
CREATE TABLE IF NOT EXISTS "sap_lib_items" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"ext" text NOT NULL,
	"kind" text NOT NULL,
	"area" text NOT NULL,
	"module" text NOT NULL,
	"parent_ext" text DEFAULT '' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"summary" text DEFAULT '' NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"phase" text DEFAULT '' NOT NULL,
	"product" text DEFAULT '' NOT NULL,
	"source" text NOT NULL,
	"license" text DEFAULT '' NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"body" text,
	"hash" text DEFAULT '' NOT NULL,
	"search" tsvector GENERATED ALWAYS AS (
		setweight(to_tsvector('simple', coalesce("title", '')), 'A') ||
		setweight(to_tsvector('simple', coalesce("summary", '') || ' ' || coalesce("product", '') || ' ' || coalesce("phase", '')), 'B') ||
		setweight(to_tsvector('simple', left(coalesce("body", ''), 100000)), 'C')
	) STORED,
	"gone_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sap_lib_items_kind_chk" CHECK ("kind" in ('cert','course','unit','lesson','guide','doc','tutorial')),
	CONSTRAINT "sap_lib_items_area_chk" CHECK ("area" in ('SuccessFactors','HCM','BTP')),
	CONSTRAINT "sap_lib_items_len" CHECK (char_length("ext") <= 600 and char_length("title") between 1 and 500 and char_length("summary") <= 4000 and char_length("url") <= 2000 and char_length(coalesce("body", '')) <= 2000000)
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sap_lib_items_ext_uq" ON "sap_lib_items" USING btree ("ext");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_items_module_idx" ON "sap_lib_items" USING btree ("module","kind","sort");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_items_parent_idx" ON "sap_lib_items" USING btree ("parent_ext");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_items_url_idx" ON "sap_lib_items" USING btree ("url");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_items_search_idx" ON "sap_lib_items" USING gin ("search");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sap_lib_vectors" (
	"item_id" uuid NOT NULL REFERENCES "public"."sap_lib_items"("id") ON DELETE cascade,
	"chunk_no" integer NOT NULL,
	"content_hash" text NOT NULL,
	"model" text NOT NULL,
	"embedding" vector(384) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sap_lib_vectors_pk" PRIMARY KEY ("item_id","chunk_no")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_vectors_hnsw_idx" ON "sap_lib_vectors" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sap_lib_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"version" text DEFAULT '' NOT NULL,
	"license" text DEFAULT '' NOT NULL,
	"items" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT '' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"synced_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sap_lib_progress" (
	"tenant_id" uuid NOT NULL REFERENCES "public"."tenants"("id") ON DELETE cascade,
	"user_id" uuid NOT NULL REFERENCES "public"."users"("id") ON DELETE cascade,
	"item_id" uuid NOT NULL REFERENCES "public"."sap_lib_items"("id") ON DELETE cascade,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sap_lib_progress_pk" PRIMARY KEY ("user_id","item_id")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_progress_owner_idx" ON "sap_lib_progress" USING btree ("tenant_id","user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sap_lib_posts" (
	"id" uuid PRIMARY KEY DEFAULT uuid_generate_v7() NOT NULL,
	"tenant_id" uuid NOT NULL REFERENCES "public"."tenants"("id") ON DELETE cascade,
	"author_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
	"kind" text NOT NULL,
	"module" text NOT NULL,
	"item_id" uuid REFERENCES "public"."sap_lib_items"("id") ON DELETE set null,
	"page_url" text DEFAULT '' NOT NULL,
	"page_title" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "sap_lib_posts_kind_chk" CHECK ("kind" in ('note','question')),
	CONSTRAINT "sap_lib_posts_len" CHECK (char_length("body") between 1 and 8000 and char_length("answer") <= 8000 and char_length("module") <= 40 and char_length("page_url") <= 2000 and char_length("page_title") <= 500)
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_posts_module_idx" ON "sap_lib_posts" USING btree ("tenant_id","module","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_posts_item_idx" ON "sap_lib_posts" USING btree ("tenant_id","item_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sap_lib_posts_url_idx" ON "sap_lib_posts" USING btree ("tenant_id","page_url");--> statement-breakpoint
ALTER TABLE "sap_lib_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sap_lib_posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sap_lib_progress' AND policyname = 'sap_lib_progress_owner') THEN
    CREATE POLICY "sap_lib_progress_owner" ON "sap_lib_progress" FOR ALL TO kh_app
      USING (tenant_id = kh_tenant_id() AND user_id = kh_user_id())
      WITH CHECK (tenant_id = kh_tenant_id() AND user_id = kh_user_id());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'sap_lib_posts' AND policyname = 'sap_lib_posts_tenant') THEN
    CREATE POLICY "sap_lib_posts_tenant" ON "sap_lib_posts" FOR ALL TO kh_app
      USING (tenant_id = kh_tenant_id()) WITH CHECK (tenant_id = kh_tenant_id());
  END IF;
END $$;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sap_lib_items", "sap_lib_vectors", "sap_lib_sources", "sap_lib_progress", "sap_lib_posts" TO kh_app;--> statement-breakpoint
INSERT INTO modules (id, grp, label_pt, label_en, sort) VALUES
  ('saplib', 'sap', 'Biblioteca SAP', 'SAP Library', 45)
ON CONFLICT (id) DO NOTHING;--> statement-breakpoint
INSERT INTO "plan_modules" ("plan_id", "module_id")
SELECT p."id", 'saplib' FROM "plans" p WHERE p."code" IN ('SAP','ULTRA')
ON CONFLICT DO NOTHING;
