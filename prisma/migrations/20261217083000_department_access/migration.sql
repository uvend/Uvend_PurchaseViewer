ALTER TABLE "Department" ADD COLUMN "slug" TEXT;
ALTER TABLE "Department" ADD COLUMN "modules" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "Department_slug_key" ON "Department"("slug");
