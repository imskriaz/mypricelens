-- Additional regression cases where an ingredient/flavour token must not
-- override the actual product form.
CREATE TEMP TABLE _forms(category_slug text, slug text, name text, keywords text, sort_order int) ON COMMIT DROP;
INSERT INTO _forms VALUES
 ('bakery-pantry','crackers','Crackers','["cracker","crackers"]',17),
 ('bakery-pantry','soup','Soup','["soup","soups"]',18),
 ('meat-fish','burger-patty','Burger patty','["burger patty","burger patties"]',19),
 ('personal-care','face-cleanser','Face cleanser','["face cleanser","facial cleanser"]',16),
 ('toys-games','toy-game','Toy game','["toy game","musical game","bath toy"]',19);

INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,"sortOrder",active,"createdAt","updatedAt")
SELECT 'generic-form-'||substr(md5(f.category_slug||'|'||f.slug),1,20),ci.id,f.slug,f.name,f.keywords,f.sort_order,true,NOW(),NOW()
FROM _forms f JOIN "CategoryIdentity" ci ON ci.slug=f.category_slug
ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET name=EXCLUDED.name,keywords=EXCLUDED.keywords,active=true,"updatedAt"=NOW();

WITH resolved AS (
 SELECT pi.id,
   CASE
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(whiskas|me[ -]?o|cat[ -]food)([^a-z]|$)' THEN 'pet-supplies|cat-food'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(dog[ -]food)([^a-z]|$)' THEN 'pet-supplies|dog-food'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(biryani[ -](mix|masala)|curry[ -]masala|spice[ -]mix)([^a-z]|$)' THEN 'bakery-pantry|masala'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(noodle|noodles|vermicelli|semai)([^a-z]|$)' THEN 'bakery-pantry|noodles'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(cracker|crackers)([^a-z]|$)' THEN 'bakery-pantry|crackers'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(soup|soups)([^a-z]|$)' THEN 'bakery-pantry|soup'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(burger[ -](patty|patties)|chicken[ -]burgers?|beef[ -]burgers?)([^a-z]|$)' THEN 'meat-fish|burger-patty'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(face|facial|milk)[ -]cleanser([^a-z]|$)' THEN 'personal-care|face-cleanser'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(bathing[ -]bar|body[ -]soap|baby[ -]soap)([^a-z]|$)' THEN 'personal-care|soap'
    WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(fishing[ -]game|fish[ -](bath[ -]toy|game)|musical[ -].*[ -]game)([^a-z]|$)' THEN 'toys-games|toy-game'
   END key
 FROM "ProductIdentity" pi
), chosen AS (
 SELECT id,split_part(key,'|',1) category_slug,split_part(key,'|',2) generic_slug FROM resolved WHERE key IS NOT NULL
)
UPDATE "ProductIdentity" pi SET "genericProductId"=gp.id,"updatedAt"=NOW()
FROM chosen JOIN "CategoryIdentity" ci ON ci.slug=chosen.category_slug
JOIN "GenericProduct" gp ON gp."categoryIdentityId"=ci.id AND gp.slug=chosen.generic_slug
WHERE pi.id=chosen.id;

UPDATE "Product" p SET "categoryId"=target.id,"updatedAt"=NOW()
FROM "ProductIdentity" pi JOIN "GenericProduct" gp ON gp.id=pi."genericProductId"
JOIN "Category" target ON target."canonicalCategoryId"=gp."categoryIdentityId"
WHERE p."canonicalProductId"=pi.id AND target."countryId"=p."countryId" AND p."categoryId"<>target.id;

