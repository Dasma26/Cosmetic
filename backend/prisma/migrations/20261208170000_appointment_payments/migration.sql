-- Rendez-vous : encaissements datés (chiffre d'affaires) et paiement au salon

ALTER TABLE "Appointment"
  ADD COLUMN "depositPaidAt" TIMESTAMP(3),
  ADD COLUMN "onSitePaidCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "onSiteMethod" TEXT,
  ADD COLUMN "completedAt" TIMESTAMP(3);

-- Reprise de l'existant : un paiement en ligne est réglé à la réservation
UPDATE "Appointment" SET "depositPaidAt" = "createdAt" WHERE "depositPaidCents" > 0;

-- Prestations déjà réalisées : le solde est considéré comme encaissé au salon le jour du rendez-vous
UPDATE "Appointment"
SET "completedAt" = "endAt",
    "onSitePaidCents" = GREATEST("priceCents" - ("depositPaidCents" - "depositRefundedCents"), 0)
WHERE "status" = 'COMPLETED';

CREATE INDEX "Appointment_tenantId_depositPaidAt_idx" ON "Appointment"("tenantId", "depositPaidAt");
CREATE INDEX "Appointment_tenantId_completedAt_idx" ON "Appointment"("tenantId", "completedAt");
