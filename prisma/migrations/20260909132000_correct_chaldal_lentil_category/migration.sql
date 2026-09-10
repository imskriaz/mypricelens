UPDATE "HarvestDefinition"
SET "config" = replace("config", 'https://chaldal.com/lentils', 'https://chaldal.com/dal-or-lentil'),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'chaldal';
