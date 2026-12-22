// Biblioteca SAP (migration 0068). Items, vectors and sources are reference
// data shared by every tenant (no tenant, no RLS), filled by the worker only.
// Progress is each person's; posts (notes, practice questions) are the team's.
// The generated full-text column "search" is used through sql`` only.
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { tenants, users } from './identity';
import { EMBED_DIMS } from './search';

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const sapLibItems = pgTable(
  'sap_lib_items',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuid_generate_v7()`),
    /** stable key from the source: cert:C_THR81, lesson:<course>#u#l, doc:<repo>/<path>, guide:<url> */
    ext: text('ext').notNull(),
    kind: text('kind').notNull(),
    area: text('area').notNull(),
    module: text('module').notNull(),
    parentExt: text('parent_ext').notNull().default(''),
    sort: integer('sort').notNull().default(0),
    title: text('title').notNull(),
    summary: text('summary').notNull().default(''),
    url: text('url').notNull().default(''),
    phase: text('phase').notNull().default(''),
    product: text('product').notNull().default(''),
    source: text('source').notNull(),
    license: text('license').notNull().default(''),
    meta: jsonb('meta').notNull().default({}),
    /** Markdown, only for openly licensed documentation */
    body: text('body'),
    hash: text('hash').notNull().default(''),
    goneAt: ts('gone_at'),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('sap_lib_items_module_idx').on(t.module, t.kind, t.sort)],
);

export const sapLibVectors = pgTable(
  'sap_lib_vectors',
  {
    itemId: uuid('item_id')
      .notNull()
      .references(() => sapLibItems.id, { onDelete: 'cascade' }),
    chunkNo: integer('chunk_no').notNull(),
    contentHash: text('content_hash').notNull(),
    model: text('model').notNull(),
    embedding: vector('embedding', { dimensions: EMBED_DIMS }).notNull(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: 'sap_lib_vectors_pk', columns: [t.itemId, t.chunkNo] })],
);

export const sapLibSources = pgTable('sap_lib_sources', {
  id: text('id').primaryKey(),
  version: text('version').notNull().default(''),
  license: text('license').notNull().default(''),
  items: integer('items').notNull().default(0),
  status: text('status').notNull().default(''),
  error: text('error').notNull().default(''),
  syncedAt: ts('synced_at'),
});

export const sapLibProgress = pgTable(
  'sap_lib_progress',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => sapLibItems.id, { onDelete: 'cascade' }),
    doneAt: ts('done_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: 'sap_lib_progress_pk', columns: [t.userId, t.itemId] })],
);

export const sapLibPosts = pgTable('sap_lib_posts', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuid_generate_v7()`),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  kind: text('kind').notNull(),
  module: text('module').notNull(),
  itemId: uuid('item_id').references(() => sapLibItems.id, { onDelete: 'set null' }),
  pageUrl: text('page_url').notNull().default(''),
  pageTitle: text('page_title').notNull().default(''),
  body: text('body').notNull(),
  answer: text('answer').notNull().default(''),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
  deletedAt: ts('deleted_at'),
});
