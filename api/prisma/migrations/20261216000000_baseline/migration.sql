-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'ADVOCATE',
    "permissions" TEXT NOT NULL DEFAULT '[]',
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isEmailVerified" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifiedAt" DATETIME,
    "emailVerifyToken" TEXT,
    "emailVerifyExpiry" DATETIME,
    "resetPasswordToken" TEXT,
    "resetPasswordExpiry" DATETIME,
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecret" TEXT,
    "mfaPendingSecret" TEXT,
    "refreshToken" TEXT,
    "lastLoginAt" DATETIME,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "passwordChangedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME
);

-- CreateTable
CREATE TABLE "email_otps" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "userId" TEXT,
    "purpose" TEXT NOT NULL DEFAULT 'LOGIN',
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "consumedAt" DATETIME,
    "lastSentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "email_otps_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "advocate_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "advocateCode" TEXT,
    "name" TEXT NOT NULL,
    "barCouncilNumber" TEXT,
    "enrollmentNumber" TEXT,
    "designation" TEXT,
    "specialization" TEXT,
    "experience" INTEGER,
    "profilePhoto" TEXT,
    "bio" TEXT,
    "officeName" TEXT,
    "officeAddress" TEXT,
    "officePhone" TEXT,
    "officeMobile" TEXT NOT NULL DEFAULT '',
    "officeEmail" TEXT,
    "officeWebsite" TEXT,
    "officeLogo" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "advocate_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "staff_accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "advocateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "staff_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "staff_accounts_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "staff_permissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "staffId" TEXT NOT NULL,
    "viewCases" BOOLEAN NOT NULL DEFAULT true,
    "addCases" BOOLEAN NOT NULL DEFAULT false,
    "editCases" BOOLEAN NOT NULL DEFAULT false,
    "uploadDocuments" BOOLEAN NOT NULL DEFAULT false,
    "manageHearings" BOOLEAN NOT NULL DEFAULT false,
    "addHearingNotes" BOOLEAN NOT NULL DEFAULT false,
    "manageTasks" BOOLEAN NOT NULL DEFAULT false,
    "viewClients" BOOLEAN NOT NULL DEFAULT true,
    "manageCalendar" BOOLEAN NOT NULL DEFAULT false,
    "viewFinancials" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "staff_permissions_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff_accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "court_categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameTA" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "court_categories_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "courts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "district" TEXT,
    "state" TEXT NOT NULL DEFAULT 'Tamil Nadu',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "courts_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "courts_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "court_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "cases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "courtId" TEXT,
    "caseTitle" TEXT NOT NULL,
    "caseNumber" TEXT NOT NULL,
    "caseType" TEXT NOT NULL,
    "cnrNumber" TEXT,
    "filingNumber" TEXT,
    "filingDate" DATETIME,
    "petitionerName" TEXT NOT NULL,
    "respondentName" TEXT NOT NULL,
    "oppositePartyAdvocate" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "feeStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "nextHearingDate" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "cases_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "cases_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "courts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "connected_cases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "parentCaseId" TEXT NOT NULL,
    "childCaseId" TEXT NOT NULL,
    "relationshipType" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "connected_cases_parentCaseId_fkey" FOREIGN KEY ("parentCaseId") REFERENCES "cases" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "connected_cases_childCaseId_fkey" FOREIGN KEY ("childCaseId") REFERENCES "cases" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "whatsapp" TEXT,
    "email" TEXT,
    "address" TEXT,
    "additionalInfo" TEXT,
    "notes" TEXT,
    "feeStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "clients_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "client_cases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "client_cases_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "client_cases_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "cases" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "hearings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "caseId" TEXT NOT NULL,
    "hearingDate" DATETIME NOT NULL,
    "hearingType" TEXT NOT NULL DEFAULT 'OTHER',
    "purpose" TEXT,
    "proceedings" TEXT,
    "notes" TEXT,
    "privateNotes" TEXT,
    "ordersPassedOn" TEXT,
    "nextHearingDate" DATETIME,
    "remarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "hearings_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "cases" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "hearing_documents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "hearingId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hearing_documents_hearingId_fkey" FOREIGN KEY ("hearingId") REFERENCES "hearings" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "hearing_documents_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "documents" (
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

-- CreateTable
CREATE TABLE "document_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "document_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT,
    "categoryId" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'PRIVATE',
    "name" TEXT NOT NULL,
    "nameTA" TEXT,
    "category" TEXT NOT NULL DEFAULT 'OTHER',
    "description" TEXT,
    "originalName" TEXT,
    "storageKey" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "previewText" TEXT,
    "pageCount" INTEGER,
    "placeholderCount" INTEGER NOT NULL DEFAULT 0,
    "placeholders" TEXT NOT NULL DEFAULT '[]',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "assignedToAll" BOOLEAN NOT NULL DEFAULT true,
    "pricingType" TEXT NOT NULL DEFAULT 'FREE',
    "price" INTEGER,
    "listed" BOOLEAN NOT NULL DEFAULT false,
    "moderationStatus" TEXT NOT NULL DEFAULT 'NOT_REQUIRED',
    "moderationNote" TEXT,
    "downloadCount" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdByUserId" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "document_templates_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_templates_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "template_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "template_categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "nameTA" TEXT,
    "description" TEXT,
    "icon" TEXT,
    "color" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "template_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "templateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "template_versions_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "document_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "paymentId" TEXT,
    "amount" INTEGER NOT NULL DEFAULT 1000,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "templateId" TEXT,
    "templateName" TEXT,
    "templateNameTA" TEXT,
    "templateType" TEXT,
    "priceSource" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'test',
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "method" TEXT,
    "receipt" TEXT,
    "signature" TEXT,
    "failureReason" TEXT,
    "notes" TEXT,
    "gatewayStatus" TEXT,
    "refundId" TEXT,
    "refundAmount" INTEGER,
    "refundedTotal" INTEGER NOT NULL DEFAULT 0,
    "refundedAt" DATETIME,
    "paidAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "document_payments_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_payments_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "defaultTemplatePrice" INTEGER NOT NULL DEFAULT 1000,
    "advocateRevenuePercent" INTEGER NOT NULL DEFAULT 0,
    "advocateTemplateFee" INTEGER NOT NULL DEFAULT 1000,
    "moderationEnabled" BOOLEAN NOT NULL DEFAULT false,
    "payoutPolicy" TEXT,
    "purchaseAccessDays" INTEGER NOT NULL DEFAULT 0,
    "adminNotificationEmail" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "template_reports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "templateId" TEXT NOT NULL,
    "reporterAdvocateId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "details" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionNote" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "template_reports_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "template_reports_reporterAdvocateId_fkey" FOREIGN KEY ("reporterAdvocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "template_earnings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paymentRecordId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "uploaderAdvocateId" TEXT NOT NULL,
    "buyerAdvocateId" TEXT NOT NULL,
    "grossAmount" INTEGER NOT NULL,
    "advocatePercent" INTEGER NOT NULL,
    "advocateAmount" INTEGER NOT NULL,
    "platformAmount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "payoutId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "template_earnings_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "document_payments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "template_earnings_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "template_earnings_uploaderAdvocateId_fkey" FOREIGN KEY ("uploaderAdvocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "template_earnings_buyerAdvocateId_fkey" FOREIGN KEY ("buyerAdvocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "template_earnings_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "advocate_payouts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "advocate_payouts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "method" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "paidAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "advocate_payouts_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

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

-- CreateTable
CREATE TABLE "document_downloads" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "paymentId" TEXT,
    "advocateId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_downloads_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_downloads_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "document_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "document_downloads_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "payment_webhook_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paymentId" TEXT,
    "eventId" TEXT,
    "event" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "signatureOk" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "error" TEXT,
    "processedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payment_webhook_logs_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "document_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "refund_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "paymentRecordId" TEXT NOT NULL,
    "advocateId" TEXT NOT NULL,
    "requestedAmount" INTEGER NOT NULL,
    "processedAmount" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "explanation" TEXT,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "adminNote" TEXT,
    "reviewedByUserId" TEXT,
    "reviewedAt" DATETIME,
    "approvedByUserId" TEXT,
    "approvedAt" DATETIME,
    "rejectedAt" DATETIME,
    "razorpayRefundId" TEXT,
    "refundGatewayStatus" TEXT,
    "processedAt" DATETIME,
    "failureReason" TEXT,
    "adminEmailSent" BOOLEAN NOT NULL DEFAULT false,
    "adminEmailError" TEXT,
    "advocateEmailSent" BOOLEAN NOT NULL DEFAULT false,
    "advocateEmailError" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "refund_requests_paymentRecordId_fkey" FOREIGN KEY ("paymentRecordId") REFERENCES "document_payments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "refund_requests_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "payment_audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "orderId" TEXT,
    "paymentId" TEXT,
    "refundId" TEXT,
    "actorUserId" TEXT,
    "actorRole" TEXT,
    "actorAdvocateId" TEXT,
    "metadata" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "app_counters" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "speech_recognition_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "documentId" TEXT,
    "language" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'browser-web-speech',
    "transcriptLength" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "speech_recognition_logs_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "font_assets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "family" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "publicUrl" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "uploadedByUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "document_settings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "defaultFontFamily" TEXT NOT NULL DEFAULT 'Times New Roman',
    "defaultFontSize" INTEGER NOT NULL DEFAULT 12,
    "defaultPageSize" TEXT NOT NULL DEFAULT 'A4',
    "defaultOrientation" TEXT NOT NULL DEFAULT 'portrait',
    "autoSaveSeconds" INTEGER NOT NULL DEFAULT 30,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "document_settings_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "caseId" TEXT,
    "clientId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "dueDate" DATETIME,
    "dueTime" TEXT,
    "reminderAt" DATETIME,
    "assignedTo" TEXT,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "tasks_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tasks_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "cases" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "tasks_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "taskId" TEXT,
    "title" TEXT NOT NULL,
    "message" TEXT,
    "scheduledAt" DATETIME NOT NULL,
    "channels" TEXT NOT NULL DEFAULT 'IN_APP',
    "isCancelled" BOOLEAN NOT NULL DEFAULT false,
    "firedAt" DATETIME,
    "bullJobId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "reminders_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "reminders_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "reminder_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reminderId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "sentAt" DATETIME,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reminder_logs_reminderId_fkey" FOREIGN KEY ("reminderId") REFERENCES "reminders" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" TEXT,
    "dedupeKey" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME,
    "allDay" BOOLEAN NOT NULL DEFAULT false,
    "eventType" TEXT NOT NULL,
    "color" TEXT,
    "caseId" TEXT,
    "taskId" TEXT,
    "hearingId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "calendar_events_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "clientId" TEXT,
    "caseId" TEXT,
    "description" TEXT NOT NULL,
    "totalAgreedFees" REAL NOT NULL DEFAULT 0,
    "amountPaid" REAL NOT NULL,
    "paymentDate" DATETIME NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'CASH',
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "notes" TEXT,
    "receiptNumber" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "payments_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "payments_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "payments_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "cases" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "category" TEXT NOT NULL,
    "date" DATETIME NOT NULL,
    "notes" TEXT,
    "receiptKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "expenses_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "legal_references" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "advocateId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'OTHER',
    "content" TEXT,
    "citation" TEXT,
    "externalUrl" TEXT,
    "tags" TEXT NOT NULL DEFAULT '[]',
    "isBookmarked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "legal_references_advocateId_fkey" FOREIGN KEY ("advocateId") REFERENCES "advocate_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "result" TEXT,
    "oldValues" TEXT,
    "newValues" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "security_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "email" TEXT,
    "userId" TEXT,
    "actorRole" TEXT,
    "result" TEXT NOT NULL DEFAULT 'SUCCESS',
    "reason" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "metadata" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "user_settings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en',
    "theme" TEXT NOT NULL DEFAULT 'dark',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
    "pushNotifications" BOOLEAN NOT NULL DEFAULT true,
    "inAppNotifications" BOOLEAN NOT NULL DEFAULT true,
    "browserNotifications" BOOLEAN NOT NULL DEFAULT true,
    "defaultReminderDays" TEXT NOT NULL DEFAULT '[7,3,1]',
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "user_settings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");

-- CreateIndex
CREATE INDEX "email_otps_email_purpose_createdAt_idx" ON "email_otps"("email", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "email_otps_expiresAt_idx" ON "email_otps"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "advocate_profiles_userId_key" ON "advocate_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "advocate_profiles_advocateCode_key" ON "advocate_profiles"("advocateCode");

-- CreateIndex
CREATE INDEX "advocate_profiles_userId_idx" ON "advocate_profiles"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_accounts_userId_key" ON "staff_accounts"("userId");

-- CreateIndex
CREATE INDEX "staff_accounts_advocateId_idx" ON "staff_accounts"("advocateId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_permissions_staffId_key" ON "staff_permissions"("staffId");

-- CreateIndex
CREATE INDEX "court_categories_advocateId_idx" ON "court_categories"("advocateId");

-- CreateIndex
CREATE UNIQUE INDEX "court_categories_advocateId_name_key" ON "court_categories"("advocateId", "name");

-- CreateIndex
CREATE INDEX "courts_advocateId_idx" ON "courts"("advocateId");

-- CreateIndex
CREATE INDEX "courts_categoryId_idx" ON "courts"("categoryId");

-- CreateIndex
CREATE INDEX "cases_advocateId_idx" ON "cases"("advocateId");

-- CreateIndex
CREATE INDEX "cases_courtId_idx" ON "cases"("courtId");

-- CreateIndex
CREATE INDEX "cases_status_idx" ON "cases"("status");

-- CreateIndex
CREATE INDEX "cases_nextHearingDate_idx" ON "cases"("nextHearingDate");

-- CreateIndex
CREATE INDEX "cases_caseNumber_idx" ON "cases"("caseNumber");

-- CreateIndex
CREATE INDEX "connected_cases_parentCaseId_idx" ON "connected_cases"("parentCaseId");

-- CreateIndex
CREATE UNIQUE INDEX "connected_cases_parentCaseId_childCaseId_key" ON "connected_cases"("parentCaseId", "childCaseId");

-- CreateIndex
CREATE INDEX "clients_advocateId_idx" ON "clients"("advocateId");

-- CreateIndex
CREATE INDEX "clients_name_idx" ON "clients"("name");

-- CreateIndex
CREATE INDEX "clients_phone_idx" ON "clients"("phone");

-- CreateIndex
CREATE INDEX "client_cases_clientId_idx" ON "client_cases"("clientId");

-- CreateIndex
CREATE INDEX "client_cases_caseId_idx" ON "client_cases"("caseId");

-- CreateIndex
CREATE UNIQUE INDEX "client_cases_clientId_caseId_key" ON "client_cases"("clientId", "caseId");

-- CreateIndex
CREATE INDEX "hearings_caseId_idx" ON "hearings"("caseId");

-- CreateIndex
CREATE INDEX "hearings_hearingDate_idx" ON "hearings"("hearingDate");

-- CreateIndex
CREATE UNIQUE INDEX "hearing_documents_hearingId_documentId_key" ON "hearing_documents"("hearingId", "documentId");

-- CreateIndex
CREATE INDEX "documents_advocateId_idx" ON "documents"("advocateId");

-- CreateIndex
CREATE INDEX "documents_caseId_idx" ON "documents"("caseId");

-- CreateIndex
CREATE INDEX "documents_type_idx" ON "documents"("type");

-- CreateIndex
CREATE INDEX "documents_category_idx" ON "documents"("category");

-- CreateIndex
CREATE INDEX "documents_paymentStatus_idx" ON "documents"("paymentStatus");

-- CreateIndex
CREATE INDEX "documents_isGenerated_idx" ON "documents"("isGenerated");

-- CreateIndex
CREATE INDEX "documents_templateId_idx" ON "documents"("templateId");

-- CreateIndex
CREATE INDEX "documents_paymentStatus_revisionExpiresAt_idx" ON "documents"("paymentStatus", "revisionExpiresAt");

-- CreateIndex
CREATE INDEX "document_versions_documentId_idx" ON "document_versions"("documentId");

-- CreateIndex
CREATE INDEX "document_templates_advocateId_idx" ON "document_templates"("advocateId");

-- CreateIndex
CREATE INDEX "document_templates_categoryId_idx" ON "document_templates"("categoryId");

-- CreateIndex
CREATE INDEX "document_templates_scope_idx" ON "document_templates"("scope");

-- CreateIndex
CREATE INDEX "document_templates_category_idx" ON "document_templates"("category");

-- CreateIndex
CREATE INDEX "document_templates_name_idx" ON "document_templates"("name");

-- CreateIndex
CREATE INDEX "document_templates_nameTA_idx" ON "document_templates"("nameTA");

-- CreateIndex
CREATE INDEX "document_templates_listed_idx" ON "document_templates"("listed");

-- CreateIndex
CREATE INDEX "document_templates_moderationStatus_idx" ON "document_templates"("moderationStatus");

-- CreateIndex
CREATE INDEX "document_templates_pricingType_idx" ON "document_templates"("pricingType");

-- CreateIndex
CREATE UNIQUE INDEX "template_categories_name_key" ON "template_categories"("name");

-- CreateIndex
CREATE INDEX "template_versions_templateId_idx" ON "template_versions"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "template_versions_templateId_version_key" ON "template_versions"("templateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "document_payments_orderId_key" ON "document_payments"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "document_payments_paymentId_key" ON "document_payments"("paymentId");

-- CreateIndex
CREATE INDEX "document_payments_advocateId_idx" ON "document_payments"("advocateId");

-- CreateIndex
CREATE INDEX "document_payments_documentId_idx" ON "document_payments"("documentId");

-- CreateIndex
CREATE INDEX "document_payments_status_idx" ON "document_payments"("status");

-- CreateIndex
CREATE INDEX "document_payments_templateId_idx" ON "document_payments"("templateId");

-- CreateIndex
CREATE INDEX "document_payments_templateType_idx" ON "document_payments"("templateType");

-- CreateIndex
CREATE INDEX "document_payments_mode_idx" ON "document_payments"("mode");

-- CreateIndex
CREATE INDEX "document_payments_paidAt_idx" ON "document_payments"("paidAt");

-- CreateIndex
CREATE INDEX "template_reports_templateId_idx" ON "template_reports"("templateId");

-- CreateIndex
CREATE INDEX "template_reports_reporterAdvocateId_idx" ON "template_reports"("reporterAdvocateId");

-- CreateIndex
CREATE INDEX "template_reports_status_idx" ON "template_reports"("status");

-- CreateIndex
CREATE UNIQUE INDEX "template_earnings_paymentRecordId_key" ON "template_earnings"("paymentRecordId");

-- CreateIndex
CREATE INDEX "template_earnings_templateId_idx" ON "template_earnings"("templateId");

-- CreateIndex
CREATE INDEX "template_earnings_uploaderAdvocateId_idx" ON "template_earnings"("uploaderAdvocateId");

-- CreateIndex
CREATE INDEX "template_earnings_buyerAdvocateId_idx" ON "template_earnings"("buyerAdvocateId");

-- CreateIndex
CREATE INDEX "template_earnings_payoutId_idx" ON "template_earnings"("payoutId");

-- CreateIndex
CREATE INDEX "template_earnings_status_idx" ON "template_earnings"("status");

-- CreateIndex
CREATE INDEX "advocate_payouts_advocateId_idx" ON "advocate_payouts"("advocateId");

-- CreateIndex
CREATE INDEX "advocate_payouts_status_idx" ON "advocate_payouts"("status");

-- CreateIndex
CREATE INDEX "document_revisions_documentId_idx" ON "document_revisions"("documentId");

-- CreateIndex
CREATE INDEX "document_revisions_advocateId_idx" ON "document_revisions"("advocateId");

-- CreateIndex
CREATE UNIQUE INDEX "document_revisions_documentId_revisionNo_key" ON "document_revisions"("documentId", "revisionNo");

-- CreateIndex
CREATE INDEX "document_downloads_documentId_idx" ON "document_downloads"("documentId");

-- CreateIndex
CREATE INDEX "document_downloads_advocateId_idx" ON "document_downloads"("advocateId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_logs_eventId_key" ON "payment_webhook_logs"("eventId");

-- CreateIndex
CREATE INDEX "payment_webhook_logs_paymentId_idx" ON "payment_webhook_logs"("paymentId");

-- CreateIndex
CREATE INDEX "payment_webhook_logs_event_idx" ON "payment_webhook_logs"("event");

-- CreateIndex
CREATE UNIQUE INDEX "refund_requests_paymentRecordId_key" ON "refund_requests"("paymentRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "refund_requests_razorpayRefundId_key" ON "refund_requests"("razorpayRefundId");

-- CreateIndex
CREATE INDEX "refund_requests_advocateId_idx" ON "refund_requests"("advocateId");

-- CreateIndex
CREATE INDEX "refund_requests_status_idx" ON "refund_requests"("status");

-- CreateIndex
CREATE INDEX "refund_requests_createdAt_idx" ON "refund_requests"("createdAt");

-- CreateIndex
CREATE INDEX "payment_audit_logs_action_idx" ON "payment_audit_logs"("action");

-- CreateIndex
CREATE INDEX "payment_audit_logs_orderId_idx" ON "payment_audit_logs"("orderId");

-- CreateIndex
CREATE INDEX "payment_audit_logs_paymentId_idx" ON "payment_audit_logs"("paymentId");

-- CreateIndex
CREATE INDEX "payment_audit_logs_refundId_idx" ON "payment_audit_logs"("refundId");

-- CreateIndex
CREATE INDEX "payment_audit_logs_createdAt_idx" ON "payment_audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "speech_recognition_logs_advocateId_idx" ON "speech_recognition_logs"("advocateId");

-- CreateIndex
CREATE INDEX "speech_recognition_logs_documentId_idx" ON "speech_recognition_logs"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "font_assets_family_key" ON "font_assets"("family");

-- CreateIndex
CREATE UNIQUE INDEX "document_settings_advocateId_key" ON "document_settings"("advocateId");

-- CreateIndex
CREATE INDEX "tasks_advocateId_idx" ON "tasks"("advocateId");

-- CreateIndex
CREATE INDEX "tasks_caseId_idx" ON "tasks"("caseId");

-- CreateIndex
CREATE INDEX "tasks_clientId_idx" ON "tasks"("clientId");

-- CreateIndex
CREATE INDEX "tasks_status_idx" ON "tasks"("status");

-- CreateIndex
CREATE INDEX "tasks_dueDate_idx" ON "tasks"("dueDate");

-- CreateIndex
CREATE INDEX "tasks_reminderAt_idx" ON "tasks"("reminderAt");

-- CreateIndex
CREATE INDEX "reminders_advocateId_idx" ON "reminders"("advocateId");

-- CreateIndex
CREATE INDEX "reminders_scheduledAt_isCancelled_idx" ON "reminders"("scheduledAt", "isCancelled");

-- CreateIndex
CREATE INDEX "reminder_logs_reminderId_idx" ON "reminder_logs"("reminderId");

-- CreateIndex
CREATE UNIQUE INDEX "reminder_logs_reminderId_channel_key" ON "reminder_logs"("reminderId", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupeKey_key" ON "notifications"("dedupeKey");

-- CreateIndex
CREATE INDEX "notifications_userId_idx" ON "notifications"("userId");

-- CreateIndex
CREATE INDEX "notifications_isRead_idx" ON "notifications"("isRead");

-- CreateIndex
CREATE INDEX "calendar_events_advocateId_idx" ON "calendar_events"("advocateId");

-- CreateIndex
CREATE INDEX "calendar_events_startDate_idx" ON "calendar_events"("startDate");

-- CreateIndex
CREATE INDEX "payments_advocateId_idx" ON "payments"("advocateId");

-- CreateIndex
CREATE INDEX "payments_clientId_idx" ON "payments"("clientId");

-- CreateIndex
CREATE INDEX "payments_caseId_idx" ON "payments"("caseId");

-- CreateIndex
CREATE INDEX "expenses_advocateId_idx" ON "expenses"("advocateId");

-- CreateIndex
CREATE INDEX "expenses_date_idx" ON "expenses"("date");

-- CreateIndex
CREATE INDEX "legal_references_advocateId_idx" ON "legal_references"("advocateId");

-- CreateIndex
CREATE INDEX "legal_references_type_idx" ON "legal_references"("type");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_result_idx" ON "audit_logs"("result");

-- CreateIndex
CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs"("entity");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE INDEX "security_events_action_idx" ON "security_events"("action");

-- CreateIndex
CREATE INDEX "security_events_email_idx" ON "security_events"("email");

-- CreateIndex
CREATE INDEX "security_events_createdAt_idx" ON "security_events"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "user_settings_userId_key" ON "user_settings"("userId");
