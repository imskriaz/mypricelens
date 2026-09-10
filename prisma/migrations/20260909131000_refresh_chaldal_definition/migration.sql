UPDATE "HarvestDefinition"
SET
  "version" = '2026-09-09.1',
  "config" = '{"hosts":["chaldal.com"],"discovery":"embedded-category-state","categoryUrls":["https://chaldal.com/flour","https://chaldal.com/oil","https://chaldal.com/lentils","https://chaldal.com/fresh-vegetable","https://chaldal.com/fresh-fruit","https://chaldal.com/milk","https://chaldal.com/eggs","https://chaldal.com/meat-fish","https://chaldal.com/beverages","https://chaldal.com/cleaning","https://chaldal.com/personal-care"],"proof":"detail-page-state"}',
  "notes" = 'Public server-rendered category/product state with stable category cursors and exact product detail refresh.',
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'chaldal';
