-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('CARD', 'HOME_LOAN', 'PERSONAL_LOAN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'CLOSED', 'SETTLED', 'WRITTEN_OFF');

-- CreateEnum
CREATE TYPE "Ownership" AS ENUM ('INDIVIDUAL', 'JOINT', 'GUARANTOR');

-- CreateEnum
CREATE TYPE "EnquiryKind" AS ENUM ('HARD', 'SOFT');

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateTable
CREATE TABLE "DemoSession" (
    "id" UUID NOT NULL,
    "tokenDigest" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DemoSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "profileId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'DEMO',
    "bureau" TEXT NOT NULL,
    "modelVersion" TEXT,
    "score" INTEGER,
    "reportDate" DATE NOT NULL,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "lender" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "status" "AccountStatus" NOT NULL,
    "ownership" "Ownership" NOT NULL,
    "secured" BOOLEAN,
    "recognised" BOOLEAN,
    "openedOn" DATE,
    "reportedOn" DATE NOT NULL,
    "limitPaise" BIGINT,
    "balancePaise" BIGINT,
    "overduePaise" BIGINT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "accountId" UUID NOT NULL,
    "period" DATE NOT NULL,
    "dpd" INTEGER,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("accountId","period")
);

-- CreateTable
CREATE TABLE "Enquiry" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "kind" "EnquiryKind" NOT NULL,
    "lender" TEXT NOT NULL,
    "madeOn" DATE NOT NULL,

    CONSTRAINT "Enquiry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Analysis" (
    "id" UUID NOT NULL,
    "reportId" UUID NOT NULL,
    "ruleVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metrics" JSONB NOT NULL,

    CONSTRAINT "Analysis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Recommendation" (
    "analysisId" UUID NOT NULL,
    "rank" INTEGER NOT NULL,
    "ruleId" TEXT NOT NULL,
    "severity" "Severity" NOT NULL,
    "evidence" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "action" TEXT NOT NULL,

    CONSTRAINT "Recommendation_pkey" PRIMARY KEY ("analysisId","rank")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemoSession_tokenDigest_key" ON "DemoSession"("tokenDigest");

-- CreateIndex
CREATE INDEX "DemoSession_expiresAt_idx" ON "DemoSession"("expiresAt");

-- CreateIndex
CREATE INDEX "Report_sessionId_reportDate_idx" ON "Report"("sessionId", "reportDate");

-- CreateIndex
CREATE UNIQUE INDEX "Report_sessionId_profileId_key" ON "Report"("sessionId", "profileId");

-- CreateIndex
CREATE INDEX "Account_reportId_idx" ON "Account"("reportId");

-- CreateIndex
CREATE INDEX "Enquiry_reportId_madeOn_idx" ON "Enquiry"("reportId", "madeOn");

-- CreateIndex
CREATE UNIQUE INDEX "Analysis_reportId_ruleVersion_key" ON "Analysis"("reportId", "ruleVersion");

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DemoSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Analysis" ADD CONSTRAINT "Analysis_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "Report"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Recommendation" ADD CONSTRAINT "Recommendation_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "Analysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "Report" ADD CHECK ("source" = 'DEMO' AND "score" BETWEEN 300 AND 900 OR "source" = 'DEMO' AND "score" IS NULL);
ALTER TABLE "Account" ADD CHECK ("limitPaise" >= 0 AND "balancePaise" >= 0 AND "overduePaise" >= 0 AND "openedOn" <= "reportedOn");
ALTER TABLE "Payment" ADD CHECK ("dpd" >= 0 AND EXTRACT(DAY FROM "period") = 1);
ALTER TABLE "Recommendation" ADD CHECK ("rank" > 0);
