-- Programme revendeurs : réglages, fiches, commandes au tarif professionnel et conditions de vente

-- CreateEnum
CREATE TYPE "ResellerStatus" AS ENUM ('PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED');

-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN "reseller" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Order" ADD COLUMN "resellerId" TEXT, ADD COLUMN "resellerInfo" JSONB;

-- CreateTable
CREATE TABLE "ResellerProfile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "status" "ResellerStatus" NOT NULL DEFAULT 'PENDING',
    "email" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "siret" TEXT,
    "vatNumber" TEXT,
    "line1" TEXT,
    "postalCode" TEXT,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'FR',
    "salesChannel" TEXT NOT NULL DEFAULT 'OTHER',
    "volumeEstimate" TEXT,
    "message" TEXT,
    "locale" TEXT NOT NULL DEFAULT 'fr',
    "adminNotes" TEXT,
    "customDiscountPercent" INTEGER,
    "termsAcceptedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "submittedByAccount" BOOLEAN NOT NULL DEFAULT false,
    "showInLocator" BOOLEAN NOT NULL DEFAULT false,
    "publicName" TEXT,
    "publicAddress" TEXT,
    "publicPostalCode" TEXT,
    "publicCity" TEXT,
    "publicPhone" TEXT,
    "website" TEXT,
    "instagram" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResellerProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResellerProfile_userId_key" ON "ResellerProfile"("userId");
CREATE INDEX "ResellerProfile_tenantId_status_idx" ON "ResellerProfile"("tenantId", "status");
CREATE UNIQUE INDEX "ResellerProfile_tenantId_email_key" ON "ResellerProfile"("tenantId", "email");
CREATE INDEX "Order_tenantId_resellerId_idx" ON "Order"("tenantId", "resellerId");

-- AddForeignKey
ALTER TABLE "ResellerProfile" ADD CONSTRAINT "ResellerProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResellerProfile" ADD CONSTRAINT "ResellerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Page « Conditions de vente revendeurs » des boutiques déjà créées (modifiable dans Admin → Contenu → Pages)
INSERT INTO "Page" ("id", "tenantId", "slug", "type", "title", "blocks", "status", "publishedAt", "createdAt", "updatedAt")
SELECT 'page_reseller_' || t."id", t."id", 'conditions-revendeur', 'LEGAL',
  '{"fr": "Conditions de vente revendeurs", "en": "Reseller terms of sale"}'::jsonb,
  '[{"id": "content", "type": "richText", "visible": true, "data": {"generated": true, "html": {"fr": "<p>Les présentes conditions encadrent les ventes de Les Soins Dasma à des professionnels qui revendent ses produits. Elles complètent les conditions générales de vente.</p><h2>1. Accès au programme</h2><p>Le programme est réservé aux professionnels disposant d’une immatriculation (SIRET ou équivalent). L’accès est accordé après étude de la demande. La boutique peut refuser ou suspendre un accès, notamment en cas d’impayé, d’informations inexactes ou de manquement aux présentes conditions.</p><h2>2. Quantités minimales et remises</h2><p>La première commande et les suivantes doivent atteindre les quantités minimales en vigueur pour bénéficier du tarif revendeur. Les paliers de remise sont ceux affichés sur la page « Devenir revendeur » et dans l’espace revendeur au jour de la commande. Sauf indication contraire, la remise ne se cumule pas avec un code promotionnel.</p><h2>3. Prix de revente</h2><p>Le revendeur fixe librement ses prix de revente. Les prix publics communiqués par la boutique sont de simples prix conseillés.</p><h2>4. Paiement, livraison et réception</h2><p>La commande est payée en ligne avant expédition. Le revendeur vérifie les colis à la réception et signale toute avarie ou erreur sans délai, photos à l’appui.</p><h2>5. Conservation et traçabilité</h2><p>Les produits cosmétiques sont conservés dans leur emballage d’origine, à l’abri de la chaleur et de la lumière. Le revendeur ne modifie ni le contenu, ni l’étiquetage, ni le numéro de lot, et coopère à tout retrait ou rappel. Il transmet sans délai à la boutique tout effet indésirable signalé par ses clients.</p><h2>6. Marque et visuels</h2><p>Les photos et fiches fournies servent uniquement à la promotion des produits de la marque. Elles ne doivent pas être détournées.</p><h2>7. Retours</h2><p>Le droit de rétractation des consommateurs ne s’applique pas aux achats professionnels. Seuls les produits non conformes ou endommagés à la livraison sont repris, après accord de la boutique.</p><h2>8. Fin de la relation</h2><p>Chaque partie peut mettre fin au programme par écrit, avec un préavis raisonnable. Les commandes déjà payées sont honorées.</p>", "en": "<p>These terms govern sales by Les Soins Dasma to businesses that resell its products. They supplement the general terms of sale.</p><h2>1. Access</h2><p>The programme is reserved for registered businesses. Access is granted after review and may be refused or suspended, in particular for non-payment, inaccurate information or a breach of these terms.</p><h2>2. Minimum quantities and discounts</h2><p>Orders must reach the minimum quantities in force to receive trade pricing. Discount tiers are those shown on the “Become a reseller” page and in the reseller area on the day of the order. Unless stated otherwise, the discount cannot be combined with promo codes.</p><h2>3. Resale prices</h2><p>Resellers set their own resale prices. Public prices provided by the shop are recommendations only.</p><h2>4. Payment and delivery</h2><p>Orders are paid online before shipping. Parcels must be checked on receipt and any damage or error reported without delay, with photos.</p><h2>5. Storage and traceability</h2><p>Products are kept in their original packaging, away from heat and light. Content, labels and batch numbers must not be altered. Resellers cooperate with any withdrawal or recall and report adverse effects without delay.</p><h2>6. Brand and visuals</h2><p>Photos and product sheets may only be used to promote the brand’s products.</p><h2>7. Returns</h2><p>Consumer withdrawal rights do not apply to business purchases. Only non-conforming or damaged goods are taken back, with the shop’s agreement.</p><h2>8. Termination</h2><p>Either party may end the programme in writing with reasonable notice. Paid orders are honoured.</p>"}}}]'::jsonb,
  'PUBLISHED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Tenant" t
ON CONFLICT ("tenantId", "slug") DO NOTHING;
