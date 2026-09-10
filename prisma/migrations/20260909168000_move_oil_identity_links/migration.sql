-- Provider metadata generics use IDs prefixed with generic-, while their
-- public slugs are type-*. Move those exact identities to the friendly URLs.
UPDATE "ProductIdentity" SET "genericProductId"='generic-olive-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-a189cb9baf39647d5621';
UPDATE "ProductIdentity" SET "genericProductId"='generic-sunflower-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-f2681f5ad2e7dc560a16';
UPDATE "ProductIdentity" SET "genericProductId"='generic-soyabean-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-e87ffd94ee79c932acc4';
UPDATE "ProductIdentity" SET "genericProductId"='generic-coconut-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-f7cd4123c7cd3300cfcc';
UPDATE "ProductIdentity" SET "genericProductId"='generic-sesame-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-6a861f379df5168ca33f';
UPDATE "ProductIdentity" SET "genericProductId"='generic-groundnut-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-001d44ccbfafb4aab39d';
UPDATE "ProductIdentity" SET "genericProductId"='generic-blended-oil',"updatedAt"=NOW() WHERE "genericProductId"='generic-type-1122d5204eb30ec90137';
