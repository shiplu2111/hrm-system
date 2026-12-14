-- CreateTable (safe guard when earlier DB setups synced global_kb tables via db push)
CREATE TABLE IF NOT EXISTS "global_kb_categories" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "icon" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "global_kb_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "global_kb_articles" (
  "id" UUID NOT NULL,
  "category_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "published" BOOLEAN NOT NULL DEFAULT false,
  "is_public" BOOLEAN NOT NULL DEFAULT true,
  "view_count" INTEGER NOT NULL DEFAULT 0,
  "helpful_yes_count" INTEGER NOT NULL DEFAULT 0,
  "helpful_no_count" INTEGER NOT NULL DEFAULT 0,
  "target_countries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "target_plans" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "author_user_id" UUID,
  "author_name" TEXT,
  "last_updated_by_user_id" UUID,
  "last_updated_by_name" TEXT,
  "published_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "global_kb_articles_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "global_kb_articles"
  ADD COLUMN IF NOT EXISTS "is_public" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "helpful_yes_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "helpful_no_count" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "global_kb_categories_slug_key"
  ON "global_kb_categories"("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "global_kb_articles_slug_key"
  ON "global_kb_articles"("slug");
CREATE INDEX IF NOT EXISTS "global_kb_articles_status_published_idx"
  ON "global_kb_articles"("status", "published");
CREATE INDEX IF NOT EXISTS "global_kb_articles_status_published_is_public_idx"
  ON "global_kb_articles" ("status", "published", "is_public");
CREATE INDEX IF NOT EXISTS "global_kb_articles_category_id_idx"
  ON "global_kb_articles"("category_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'global_kb_articles_category_id_fkey'
  ) THEN
    ALTER TABLE "global_kb_articles"
      ADD CONSTRAINT "global_kb_articles_category_id_fkey"
      FOREIGN KEY ("category_id") REFERENCES "global_kb_categories"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
