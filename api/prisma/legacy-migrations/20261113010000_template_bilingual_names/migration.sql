-- Phase 1: bilingual template display names.
-- Safe additive migration: existing template names are preserved in `name`
-- (English); `nameTA` is optional for existing and new records.
ALTER TABLE "document_templates" ADD COLUMN "nameTA" TEXT;

CREATE INDEX "document_templates_name_idx" ON "document_templates"("name");
CREATE INDEX "document_templates_nameTA_idx" ON "document_templates"("nameTA");