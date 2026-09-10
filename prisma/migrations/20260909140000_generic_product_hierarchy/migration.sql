CREATE TABLE "GenericProduct" (
  "id" TEXT NOT NULL,
  "categoryIdentityId" TEXT NOT NULL,
  "parentId" TEXT,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "keywords" TEXT NOT NULL DEFAULT '[]',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GenericProduct_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductFeature" (
  "id" TEXT NOT NULL,
  "productIdentityId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "normalizedValue" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'PROVIDER',
  "confidence" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductFeature_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ProductIdentity" ADD COLUMN "genericProductId" TEXT;

CREATE UNIQUE INDEX "GenericProduct_categoryIdentityId_slug_key" ON "GenericProduct"("categoryIdentityId", "slug");
CREATE INDEX "GenericProduct_categoryIdentityId_active_sortOrder_idx" ON "GenericProduct"("categoryIdentityId", "active", "sortOrder");
CREATE INDEX "GenericProduct_parentId_active_sortOrder_idx" ON "GenericProduct"("parentId", "active", "sortOrder");
CREATE UNIQUE INDEX "ProductFeature_productIdentityId_key_normalizedValue_key" ON "ProductFeature"("productIdentityId", "key", "normalizedValue");
CREATE INDEX "ProductFeature_key_normalizedValue_idx" ON "ProductFeature"("key", "normalizedValue");
CREATE INDEX "ProductIdentity_genericProductId_mergeStatus_idx" ON "ProductIdentity"("genericProductId", "mergeStatus");

ALTER TABLE "GenericProduct" ADD CONSTRAINT "GenericProduct_categoryIdentityId_fkey" FOREIGN KEY ("categoryIdentityId") REFERENCES "CategoryIdentity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GenericProduct" ADD CONSTRAINT "GenericProduct_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "GenericProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProductFeature" ADD CONSTRAINT "ProductFeature_productIdentityId_fkey" FOREIGN KEY ("productIdentityId") REFERENCES "ProductIdentity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductIdentity" ADD CONSTRAINT "ProductIdentity_genericProductId_fkey" FOREIGN KEY ("genericProductId") REFERENCES "GenericProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

WITH definitions(id, slug, name, category_slug, keywords) AS (
  VALUES
    ('generic-rice','rice','Rice','rice-grains','["rice","chal","chawal"]'),
    ('generic-basmati-rice','basmati-rice','Basmati Rice','rice-grains','["basmati rice","basmati"]'),
    ('generic-flour','flour','Flour','rice-grains','["flour","atta","maida"]'),
    ('generic-lentils','lentils','Lentils','rice-grains','["dal","lentil","pulse","masoor","mung","moong"]'),
    ('generic-cooking-oil','cooking-oil','Cooking Oil','oil-ghee','["cooking oil","soybean oil","sunflower oil","mustard oil","canola oil"]'),
    ('generic-ghee','ghee','Ghee','oil-ghee','["ghee"]'),
    ('generic-bread','bread','Bread','bakery-pantry','["bread","bun","toast","rusk"]'),
    ('generic-sugar','sugar','Sugar','bakery-pantry','["sugar"]'),
    ('generic-salt','salt','Salt','bakery-pantry','["salt"]'),
    ('generic-noodles','noodles','Noodles','bakery-pantry','["noodle","noodles","vermicelli","semai"]'),
    ('generic-spices','spices','Spices','bakery-pantry','["spice","masala","turmeric"]'),
    ('generic-vegetables','vegetables','Vegetables','vegetables','["vegetable"]'),
    ('generic-potatoes','potatoes','Potatoes','vegetables','["potato","aloo"]'),
    ('generic-onions','onions','Onions','vegetables','["onion","peyaj"]'),
    ('generic-tomatoes','tomatoes','Tomatoes','vegetables','["tomato"]'),
    ('generic-fruits','fruits','Fruits','fruits','["fruit"]'),
    ('generic-apples','apples','Apples','fruits','["apple"]'),
    ('generic-bananas','bananas','Bananas','fruits','["banana"]'),
    ('generic-milk','milk','Milk','dairy-eggs','["milk","milk powder","full cream"]'),
    ('generic-eggs','eggs','Eggs','dairy-eggs','["egg","eggs"]'),
    ('generic-cheese','cheese','Cheese','dairy-eggs','["cheese","paneer"]'),
    ('generic-yogurt','yogurt','Yogurt','dairy-eggs','["yogurt","yoghurt","curd","doi"]'),
    ('generic-fish','fish','Fish','meat-fish','["fish","hilsa","ilish","rui","katla","tilapia"]'),
    ('generic-chicken','chicken','Chicken','meat-fish','["chicken","broiler","poultry","murgi"]'),
    ('generic-beef','beef','Beef','meat-fish','["beef"]'),
    ('generic-mutton','mutton','Mutton','meat-fish','["mutton","lamb","goat"]'),
    ('generic-tea','tea','Tea','beverages','["tea"]'),
    ('generic-coffee','coffee','Coffee','beverages','["coffee","nescafe","latte"]'),
    ('generic-juice','juice','Juice','beverages','["juice"]'),
    ('generic-water','water','Water','beverages','["water"]'),
    ('generic-detergent','detergent','Detergent','household','["detergent","washing powder","laundry"]'),
    ('generic-cleaner','cleaner','Cleaner','household','["cleaner","bleach","harpic"]'),
    ('generic-tissue','tissue','Tissue','household','["tissue","paper towel"]'),
    ('generic-dishwashing','dishwashing','Dishwashing','household','["dishwash","dishwashing"]'),
    ('generic-soap','soap','Soap','personal-care','["soap","body wash"]'),
    ('generic-shampoo','shampoo','Shampoo','personal-care','["shampoo","conditioner"]'),
    ('generic-toothpaste','toothpaste','Toothpaste','personal-care','["toothpaste","tooth powder"]'),
    ('generic-lotion','lotion','Lotion','personal-care','["lotion","moisturizer","moisturiser"]')
)
INSERT INTO "GenericProduct" ("id", "categoryIdentityId", "slug", "name", "keywords", "updatedAt")
SELECT d.id, c."id", d.slug, d.name, d.keywords, CURRENT_TIMESTAMP
FROM definitions d
JOIN "CategoryIdentity" c ON c."slug" = d.category_slug;

UPDATE "GenericProduct" SET "parentId"='generic-rice' WHERE "id"='generic-basmati-rice';
UPDATE "GenericProduct" SET "parentId"='generic-vegetables' WHERE "id" IN ('generic-potatoes','generic-onions','generic-tomatoes');
UPDATE "GenericProduct" SET "parentId"='generic-fruits' WHERE "id" IN ('generic-apples','generic-bananas');
