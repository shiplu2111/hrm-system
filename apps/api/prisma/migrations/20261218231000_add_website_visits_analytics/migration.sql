-- CreateTable
CREATE TABLE "website_visits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "visitor_hash" VARCHAR(64) NOT NULL,
    "session_id" VARCHAR(64) NOT NULL,
    "path" VARCHAR(500) NOT NULL,
    "locale" VARCHAR(16),
    "country_code" VARCHAR(8) NOT NULL DEFAULT 'XX',
    "city" VARCHAR(120),
    "referrer" VARCHAR(500),
    "utm_source" VARCHAR(120),
    "device_type" VARCHAR(24) NOT NULL DEFAULT 'desktop',
    "browser" VARCHAR(40),
    "os" VARCHAR(40),
    "duration_sec" INTEGER NOT NULL DEFAULT 0,
    "is_bot" BOOLEAN NOT NULL DEFAULT false,
    "visit_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_visits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "website_visits_visit_date_idx" ON "website_visits"("visit_date");

-- CreateIndex
CREATE INDEX "website_visits_visitor_hash_visit_date_idx" ON "website_visits"("visitor_hash", "visit_date");

-- CreateIndex
CREATE INDEX "website_visits_session_id_path_idx" ON "website_visits"("session_id", "path");

-- CreateIndex
CREATE INDEX "website_visits_country_code_visit_date_idx" ON "website_visits"("country_code", "visit_date");

-- CreateIndex
CREATE INDEX "website_visits_path_visit_date_idx" ON "website_visits"("path", "visit_date");
