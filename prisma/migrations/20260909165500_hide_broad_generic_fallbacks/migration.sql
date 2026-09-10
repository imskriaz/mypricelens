-- Generic is a product-form label, never a catch-all category.  Keep the
-- assignment on every identity for auditability, but remove broad fallbacks
-- from public generic navigation until an operator classifies them.
UPDATE "GenericProduct"
SET active=false, "updatedAt"=NOW()
WHERE slug IN (
  'general-product','household-supply','baby-or-kids-product',
  'dairy-or-egg-product','fruit','pantry-food','home-or-kitchen-item',
  'sporting-or-outdoor-item','automotive-or-tool-item','personal-care-item',
  'beverage','clothing-or-accessory','electronic-device','vegetable',
  'grain-product','meat-or-seafood-product','pet-supply','stationery-or-book',
  'cosmetic','edible-oil-or-fat','cooking-oil','milk'
);
