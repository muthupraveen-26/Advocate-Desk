-- CreateTable
CREATE TABLE "document_revisions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "advocateId" TEXT NOT NULL,
    "paymentId" TEXT,
    "revisionNo" INTEGER NOT NULL,
    "versionId" TEXT,
    "storageKey" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "notes" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "savedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_revisions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_revisions_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_revisions_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "document_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "document_revisions_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "document_versions" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_documents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "caseId" TEXT,
    "name" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'OTHER',
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "thumbnailKey" TEXT,
    "editorContent" TEXT,
    "previewText" TEXT,
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "pageCount" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "paymentStatus" TEXT NOT NULL DEFAULT 'UNPAID',
    "paidAt" DATETIME,
    "isGenerated" BOOLEAN NOT NULL DEFAULT false,
    "generatedFrom" TEXT,
    "generatedValues" TEXT,
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "lastSavedAt" DATETIME,
    "pdfStorageKey" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "templateId" TEXT,
    "paymentId" TEXT,
    "revisionLimit" INTEGER NOT NULL DEFAULT 0,
    "revisionsUsed" INTEGER NOT NULL DEFAULT 0,
    "revisionExpiresAt" DATETIME,
    "originalTemplateId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "documents_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "documents_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "cases" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "documents_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_documents" ("advocateId", "caseId", "category", "createdAt", "currentVersion", "deletedAt", "editorContent", "fileSize", "generatedFrom", "generatedValues", "id", "isGenerated", "isTemplate", "lastSavedAt", "mimeType", "name", "originalName", "pageCount", "paidAt", "paymentStatus", "pdfStorageKey", "previewText", "status", "storageKey", "templateId", "thumbnailKey", "type", "updatedAt", "wordCount") SELECT "advocateId", "caseId", "category", "createdAt", "currentVersion", "deletedAt", "editorContent", "fileSize", "generatedFrom", "generatedValues", "id", "isGenerated", "isTemplate", "lastSavedAt", "mimeType", "name", "originalName", "pageCount", "paidAt", "paymentStatus", "pdfStorageKey", "previewText", "status", "storageKey", "templateId", "thumbnailKey", "type", "updatedAt", "wordCount" FROM "documents";
DROP TABLE "documents";
ALTER TABLE "new_documents" RENAME TO "documents";
CREATE INDEX "documents_advocateId_idx" ON "documents"("advocateId");
CREATE INDEX "documents_caseId_idx" ON "documents"("caseId");
CREATE INDEX "documents_type_idx" ON "documents"("type");
CREATE INDEX "documents_category_idx" ON "documents"("category");
CREATE INDEX "documents_paymentStatus_idx" ON "documents"("paymentStatus");
CREATE INDEX "documents_isGenerated_idx" ON "documents"("isGenerated");
CREATE INDEX "documents_templateId_idx" ON "documents"("templateId");
CREATE INDEX "documents_paymentStatus_revisionExpiresAt_idx" ON "documents"("paymentStatus", "revisionExpiresAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "document_revisions_documentId_idx" ON "document_revisions"("documentId");

-- CreateIndex
CREATE INDEX "document_revisions_advocateId_idx" ON "document_revisions"("advocateId");

-- CreateIndex
CREATE UNIQUE INDEX "document_revisions_documentId_revisionNo_key" ON "document_revisions"("documentId", "revisionNo");
