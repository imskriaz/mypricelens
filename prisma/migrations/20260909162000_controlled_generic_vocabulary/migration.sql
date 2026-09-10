-- Replace exact-title singleton fallbacks with reusable product-type groups.
-- Provider taxonomy leaves are preferred when available; curated form rules
-- override ingredient/flavour words. Raw provider rows remain unchanged.

UPDATE "GenericProduct" SET active=false, "updatedAt"=NOW() WHERE slug LIKE 'category-%';

INSERT INTO "CategoryIdentity" (id, slug, name, emoji, "sortOrder", "createdAt", "updatedAt")
VALUES ('category-identity-pet-supplies', 'pet-supplies', 'Pet supplies', '🐾', 18, NOW(), NOW())
ON CONFLICT (slug) DO NOTHING;

INSERT INTO "Category" (id, "canonicalCategoryId", "countryId", "parentId", slug, name, emoji, "sortOrder", origin, status)
SELECT 'category-pet-supplies-' || country.slug, ci.id, country.id, NULL, 'pet-supplies', 'Pet supplies', '🐾', 18, 'STANDARD', 'ACTIVE'
FROM "Country" country CROSS JOIN "CategoryIdentity" ci
WHERE ci.slug='pet-supplies'
ON CONFLICT ("countryId", slug) DO NOTHING;

CREATE TEMP TABLE _controlled_generic(category_slug text, slug text, name text, keywords text, sort_order int) ON COMMIT DROP;
INSERT INTO _controlled_generic VALUES
  ('household','household-supply','Household supply','[]',900),
  ('personal-care','personal-care-item','Personal care product','[]',900),
  ('oil-ghee','edible-oil-or-fat','Edible oil or fat','[]',900),
  ('bakery-pantry','pantry-food','Pantry food','[]',900),
  ('vegetables','vegetable','Vegetable','[]',900),
  ('fruits','fruit','Fruit','[]',900),
  ('dairy-eggs','dairy-or-egg-product','Dairy or egg product','[]',900),
  ('meat-fish','meat-or-seafood-product','Meat or seafood product','[]',900),
  ('beverages','beverage','Beverage','[]',900),
  ('rice-grains','grain-product','Grain product','[]',900),
  ('toys-games','toy','Toy','["toy","toys"]',900),
  ('stationery-books','stationery-or-book','Stationery or book','[]',900),
  ('beauty-cosmetics','cosmetic','Cosmetic','[]',900),
  ('clothing-accessories','clothing-or-accessory','Clothing or accessory','[]',900),
  ('electronics','electronic-device','Electronic device','[]',900),
  ('home-kitchen','home-or-kitchen-item','Home or kitchen item','[]',900),
  ('sports-outdoors','sporting-or-outdoor-item','Sporting or outdoor item','[]',900),
  ('baby-kids','baby-or-kids-product','Baby or kids product','[]',900),
  ('automotive-tools','automotive-or-tool-item','Automotive or tool item','[]',900),
  ('general-merchandise','general-product','General product','[]',900),
  ('uncategorized','general-product','General product','[]',900),
  ('pet-supplies','pet-supply','Pet supply','[]',900),
  ('pet-supplies','cat-food','Cat food','["cat food"]',20),
  ('pet-supplies','dog-food','Dog food','["dog food"]',21),
  ('bakery-pantry','fried-dal-snack','Fried dal snack','["fried dal","fried lentil"]',10),
  ('bakery-pantry','masala','Masala','["masala","curry powder","spice mix"]',20),
  ('bakery-pantry','sauce','Sauce','["sauce","ketchup"]',21),
  ('bakery-pantry','biscuits','Biscuits','["biscuit","biscuits","cookie","cookies"]',22),
  ('bakery-pantry','chocolate','Chocolate','["chocolate"]',23),
  ('bakery-pantry','chips-snacks','Chips and savoury snacks','["chips","nimko","namkeen","chanachur","corn snack"]',24),
  ('bakery-pantry','pasta','Pasta','["pasta","macaroni","spaghetti"]',25),
  ('bakery-pantry','pickle','Pickle','["pickle","achar"]',26),
  ('bakery-pantry','honey','Honey','["honey"]',27),
  ('bakery-pantry','jam-spread','Jam or spread','["jam","spread"]',28),
  ('bakery-pantry','cereal','Breakfast cereal','["cereal","corn flakes","muesli"]',29),
  ('bakery-pantry','sausage','Sausage','["sausage"]',30),
  ('household','air-freshener','Air freshener','["air freshener","room freshener"]',10),
  ('household','insect-repellent','Insect repellent','["insect repellent","mosquito repellent"]',11),
  ('personal-care','face-wash','Face wash','["face wash"]',10),
  ('personal-care','body-wash','Body wash','["body wash","shower gel"]',11),
  ('personal-care','hand-wash','Hand wash','["hand wash","handwash"]',12),
  ('personal-care','body-lotion','Body lotion','["body lotion","body milk"]',13),
  ('personal-care','face-cream','Face cream','["face cream","moisturizing cream","moisturising cream"]',14),
  ('personal-care','sanitary-pads','Sanitary pads','["sanitary pad","sanitary pads","sanitary napkin"]',15),
  ('beauty-cosmetics','perfume','Perfume','["perfume","eau de parfum","eau de toilette"," edp "," edt "]',10),
  ('beauty-cosmetics','face-serum','Face serum','["face serum","facial serum"]',11),
  ('baby-kids','diapers','Diapers','["diaper","diapers","nappy","nappies"]',10),
  ('baby-kids','baby-wipes','Baby wipes','["baby wipe","baby wipes"]',11),
  ('stationery-books','oil-pastel','Oil pastel','["oil pastel","oil pastels"]',10),
  ('stationery-books','pencil','Pencil','["pencil","pencils"]',11),
  ('stationery-books','marker','Marker','["marker","markers"]',12),
  ('stationery-books','eraser','Eraser','["eraser","erasers"]',13),
  ('stationery-books','notebook','Notebook','["notebook","note book","diary"]',14),
  ('stationery-books','book','Book','["book","books"]',15),
  ('toys-games','doll','Doll','["doll","dolls"]',10),
  ('toys-games','puzzle','Puzzle','["puzzle","puzzles"]',11),
  ('toys-games','building-blocks','Building blocks','["building blocks","blocks","lego"]',12),
  ('toys-games','toy-vehicle','Toy vehicle','["toy car","dinkey","dinky","model car"]',13),
  ('toys-games','board-game','Board game','["board game","monopoly","ludo","scrabble"]',14),
  ('toys-games','toy-gun','Toy gun','["toy gun","shooting game"]',15),
  ('toys-games','action-figure','Action figure','["action figure","figure pack"]',16),
  ('toys-games','stuffed-toy','Stuffed toy','["stuffed toy","soft toy","plush"]',17),
  ('toys-games','fishing-game','Fishing game','["fishing game"]',18),
  ('clothing-accessories','luggage','Luggage','["luggage","suitcase","suit case","trolley case","trolly case"]',10),
  ('home-kitchen','frying-pan','Frying pan','["frying pan","fry pan"]',10),
  ('home-kitchen','food-container','Food container','["food container","storage container"]',11),
  ('home-kitchen','plate','Plate','["plate","plates"]',12),
  ('electronics','headphones','Headphones','["headphone","headphones","earbuds","airpods"]',10);

INSERT INTO "GenericProduct" (id, "categoryIdentityId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT 'generic-controlled-' || substr(md5(c.category_slug || '|' || c.slug),1,20), ci.id, c.slug, c.name, c.keywords, c.sort_order, true, NOW(), NOW()
FROM _controlled_generic c JOIN "CategoryIdentity" ci ON ci.slug=c.category_slug
ON CONFLICT ("categoryIdentityId", slug) DO UPDATE
SET name=EXCLUDED.name, keywords=EXCLUDED.keywords, active=true, "updatedAt"=NOW();

-- Extract high-quality provider taxonomy leaves. JioMart l3 categories and
-- specific Al-Fatah product_type values are provider labels, not scraped SKU
-- titles, so they form reusable product-level groups.
CREATE TEMP TABLE _provider_type ON COMMIT DROP AS
WITH parsed AS (
  SELECT pi.id identity_id, p."countryId", c."canonicalCategoryId" current_category_id,
    CASE
      WHEN shop.name='JioMart' AND left(trim(COALESCE((ls."candidateMeta"::jsonb->'record'->>'attributes'),'')),1)='{'
        THEN (((ls."candidateMeta"::jsonb->'record'->>'attributes')::jsonb)->'l3-category'->>0)
      WHEN shop.name='Al-Fatah' THEN ls."candidateMeta"::jsonb->'record'->>'product_type'
      ELSE NULL
    END AS raw_type,
    CASE WHEN shop.name='JioMart' THEN 1 WHEN shop.name='Al-Fatah' THEN 2 ELSE 9 END priority
  FROM "ProductIdentity" pi
  JOIN "Product" p ON p."canonicalProductId"=pi.id
  JOIN "Category" c ON c.id=p."categoryId"
  JOIN "ListingSource" ls ON ls."productId"=p.id
  JOIN "Shop" shop ON shop.id=ls."shopId"
  JOIN "GenericProduct" current_generic ON current_generic.id=pi."genericProductId"
  WHERE current_generic.slug LIKE 'auto-%' AND ls."candidateMeta" IS NOT NULL
), cleaned AS (
  SELECT *, trim(regexp_replace(raw_type, '\\s+', ' ', 'g')) type_name
  FROM parsed WHERE raw_type IS NOT NULL
), ranked AS (
  SELECT *, row_number() OVER (PARTITION BY identity_id ORDER BY priority, length(type_name) DESC, type_name) rn
  FROM cleaned
  WHERE length(type_name) BETWEEN 2 AND 120
    AND lower(type_name) !~ '^(toys?|grocery|daily essentials|packaged food|snacks? & beverages|toddler essentials|general goods|non grocery|rl)$'
)
SELECT identity_id,
  CASE
    WHEN lower(type_name) ~ '(toy|doll|game|remote operated|dinkey|inflatable|rattle|gun|figure)' THEN 'toys-games'
    WHEN lower(type_name) ~ '(station|pencil|pen|notebook|diar|school suppl|art & craft)' THEN 'stationery-books'
    WHEN lower(type_name) ~ '(perfume|makeup|cosmetic|lip|nail|eyes|face - makeup|beauty)' THEN 'beauty-cosmetics'
    WHEN lower(type_name) ~ '(shirt|wear|clothing|bikini|night wear|apparel|luggage|suit case|backpack)' THEN 'clothing-accessories'
    WHEN lower(type_name) ~ '(headphone|electronic|battery|bulb|charger|mobile accessor)' THEN 'electronics'
    WHEN lower(type_name) ~ '(kitchen|dinnerware|container|flask|bottle|crockery|cutting|chopping|hanger)' THEN 'home-kitchen'
    WHEN lower(type_name) ~ '(sport|fitness|skate|swimming|bicycle)' THEN 'sports-outdoors'
    WHEN lower(type_name) ~ '(baby|diaper|toddler|bouncer|walker)' THEN 'baby-kids'
    WHEN lower(type_name) ~ '(clean|detergent|dishwash|mop|freshener|repellent|mosquito|tissue|laundry|washing)' THEN 'household'
    WHEN lower(type_name) ~ '(soap|shampoo|conditioner|tooth|deodorant|body wash|face wash|hair oil|sanitary|skin care|hair care|lotion)' THEN 'personal-care'
    WHEN lower(type_name) ~ '(rice|dal|atta|wheat|millet|oat|grain)' THEN 'rice-grains'
    WHEN lower(type_name) ~ '(oil|ghee|butter|margarine)' THEN 'oil-ghee'
    WHEN lower(type_name) ~ '(vegetable|onion|tomato|gourd|peas)' THEN 'vegetables'
    WHEN lower(type_name) ~ '(fruit|dates|figs|cashew|almond|walnut|pistach|raisin)' THEN 'fruits'
    WHEN lower(type_name) ~ '(milk|cheese|paneer|yogurt|curd|cream)' THEN 'dairy-eggs'
    WHEN lower(type_name) ~ '(meat|fish|chicken|beef|mutton|prawn|shrimp)' THEN 'meat-fish'
    WHEN lower(type_name) ~ '(juice|drink|tea|coffee|water|shake|smooth)' THEN 'beverages'
    WHEN lower(type_name) ~ '(biscuit|cookie|chocolate|snack|spice|masala|sauce|ketchup|pasta|noodle|bread|rusk|honey|jam|sweet|candy|dessert|soup|pickle)' THEN 'bakery-pantry'
    ELSE NULL
  END category_slug,
  CASE
    WHEN lower(type_name)='remote operated' THEN 'Remote-control toy'
    WHEN lower(type_name) IN ('dinkey','dinkeys') THEN 'Toy vehicle'
    WHEN lower(type_name) IN ('kids stationary','stationary','kids stationery') THEN 'Stationery'
    ELSE type_name
  END type_name
FROM ranked WHERE rn=1;

DELETE FROM _provider_type WHERE category_slug IS NULL;

INSERT INTO "GenericProduct" (id, "categoryIdentityId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT DISTINCT 'generic-type-' || substr(md5(pt.category_slug || '|' || lower(pt.type_name)),1,20), ci.id,
  'type-' || substr(md5(pt.category_slug || '|' || lower(pt.type_name)),1,20), pt.type_name, '[]', 300, true, NOW(), NOW()
FROM _provider_type pt JOIN "CategoryIdentity" ci ON ci.slug=pt.category_slug
ON CONFLICT DO NOTHING;

UPDATE "ProductIdentity" pi
SET "genericProductId"='generic-type-' || substr(md5(pt.category_slug || '|' || lower(pt.type_name)),1,20), "updatedAt"=NOW()
FROM _provider_type pt WHERE pi.id=pt.identity_id;

-- Product-form precedence. These rules intentionally run before raw meat,
-- fruit, milk or oil ingredient tokens.
CREATE TEMP TABLE _form_rule(priority int, category_slug text, generic_slug text, pattern text, excluded text) ON COMMIT DROP;
INSERT INTO _form_rule VALUES
 (1,'pet-supplies','cat-food','(^|[^a-z])cat[ -]food([^a-z]|$)',NULL),
 (2,'pet-supplies','dog-food','(^|[^a-z])dog[ -]food([^a-z]|$)',NULL),
 (3,'bakery-pantry','fried-dal-snack','(^|[^a-z])(fried[ -](dal|lentil))([^a-z]|$)',NULL),
 (4,'toys-games','fishing-game','(^|[^a-z])fishing[ -](game|toy)([^a-z]|$)',NULL),
 (5,'stationery-books','oil-pastel','(^|[^a-z])oil[ -]pastels?([^a-z]|$)',NULL),
 (6,'household','air-freshener','(^|[^a-z])(air|room|carpet)[ -]freshen(er|ers|ing)?([^a-z]|$)',NULL),
 (7,'personal-care','face-wash','(^|[^a-z])face[ -]wash([^a-z]|$)',NULL),
 (8,'personal-care','body-wash','(^|[^a-z])(body[ -]wash|shower[ -]gel)([^a-z]|$)',NULL),
 (9,'personal-care','hand-wash','(^|[^a-z])hand[ -]?wash([^a-z]|$)',NULL),
 (10,'personal-care','body-lotion','(^|[^a-z])(body[ -](lotion|milk)|baby[ -]lotion)([^a-z]|$)',NULL),
 (11,'beauty-cosmetics','perfume','(^|[^a-z])(perfume|eau[ -]de[ -](parfum|toilette)|edp|edt)([^a-z]|$)',NULL),
 (12,'personal-care','sanitary-pads','(^|[^a-z])(sanitary[ -](pad|pads|napkin)|menstrual[ -]pad)([^a-z]|$)',NULL),
 (13,'baby-kids','diapers','(^|[^a-z])(diaper|diapers|nappy|nappies)([^a-z]|$)',NULL),
 (14,'bakery-pantry','noodles','(^|[^a-z])(noodle|noodles|vermicelli|semai)([^a-z]|$)',NULL),
 (15,'bakery-pantry','masala','(^|[^a-z])(masala|curry[ -]powder|spice[ -]mix)([^a-z]|$)',NULL),
 (16,'bakery-pantry','sausage','(^|[^a-z])sausages?([^a-z]|$)',NULL),
 (17,'bakery-pantry','sauce','(^|[^a-z])(sauce|ketchup)([^a-z]|$)',NULL),
 (18,'bakery-pantry','biscuits','(^|[^a-z])(biscuit|biscuits|cookie|cookies)([^a-z]|$)',NULL),
 (19,'bakery-pantry','chocolate','(^|[^a-z])chocolate([^a-z]|$)',NULL),
 (20,'bakery-pantry','pasta','(^|[^a-z])(pasta|macaroni|spaghetti)([^a-z]|$)',NULL),
 (21,'bakery-pantry','chips-snacks','(^|[^a-z])(chips|nimko|namkeen|chanachur|corn[ -]snack)([^a-z]|$)',NULL),
 (22,'toys-games','doll','(^|[^a-z])dolls?([^a-z]|$)',NULL),
 (23,'toys-games','puzzle','(^|[^a-z])puzzles?([^a-z]|$)',NULL),
 (24,'toys-games','building-blocks','(^|[^a-z])(building[ -]blocks?|lego)([^a-z]|$)',NULL),
 (25,'toys-games','board-game','(^|[^a-z])(board[ -]game|monopoly|ludo|scrabble)([^a-z]|$)',NULL),
 (26,'toys-games','action-figure','(^|[^a-z])(action[ -]figure|figure[ -]pack)([^a-z]|$)',NULL),
 (27,'toys-games','stuffed-toy','(^|[^a-z])(stuffed[ -]toy|soft[ -]toy|plush)([^a-z]|$)',NULL),
 (28,'clothing-accessories','luggage','(^|[^a-z])(luggage|suit[ -]?case|troll(e|)y[ -]case)([^a-z]|$)',NULL),
 (29,'electronics','headphones','(^|[^a-z])(headphones?|earbuds?|airpods?)([^a-z]|$)',NULL),
 (30,'stationery-books','pencil','(^|[^a-z])pencils?([^a-z]|$)',NULL),
 (31,'stationery-books','marker','(^|[^a-z])markers?([^a-z]|$)',NULL),
 (32,'stationery-books','eraser','(^|[^a-z])erasers?([^a-z]|$)',NULL),
 (33,'stationery-books','notebook','(^|[^a-z])(notebook|note[ -]book|diary)([^a-z]|$)',NULL),
 (34,'bakery-pantry','pickle','(^|[^a-z])(pickle|achar)([^a-z]|$)',NULL),
 (35,'bakery-pantry','honey','(^|[^a-z])honey([^a-z]|$)',NULL),
 (36,'bakery-pantry','jam-spread','(^|[^a-z])(jam|spread)([^a-z]|$)',NULL),
 (37,'bakery-pantry','cereal','(^|[^a-z])(cereal|corn[ -]flakes|muesli)([^a-z]|$)',NULL);

WITH chosen AS (
  SELECT pi.id identity_id, rule.category_slug, rule.generic_slug
  FROM "ProductIdentity" pi
  JOIN LATERAL (
    SELECT r.* FROM _form_rule r
    WHERE lower(pi."canonicalName") ~ r.pattern
      AND (r.excluded IS NULL OR lower(pi."canonicalName") !~ r.excluded)
    ORDER BY r.priority LIMIT 1
  ) rule ON true
)
UPDATE "ProductIdentity" pi
SET "genericProductId"=gp.id, "updatedAt"=NOW()
FROM chosen JOIN "CategoryIdentity" ci ON ci.slug=chosen.category_slug
JOIN "GenericProduct" gp ON gp."categoryIdentityId"=ci.id AND gp.slug=chosen.generic_slug
WHERE pi.id=chosen.identity_id;

-- Raw commodity rules run only after the product-form rules above.
WITH commodity(priority, category_slug, generic_slug, pattern, excluded) AS (
 VALUES
 (100,'meat-fish','prawn','(^|[^a-z])prawn([^a-z]|$)','(noodle|cracker|snack|masala|sauce|cat food|dog food)'),
 (101,'meat-fish','shrimp','(^|[^a-z])shrimp([^a-z]|$)','(noodle|cracker|snack|masala|sauce|cat food|dog food)'),
 (102,'meat-fish','beef','(^|[^a-z])beef([^a-z]|$)','(masala|spice|noodle|sausage|burger|flavou?r|cat food|dog food)'),
 (103,'meat-fish','chicken','(^|[^a-z])chicken([^a-z]|$)','(masala|spice|noodle|sausage|burger|flavou?r|feed|cat food|dog food|toy|game)'),
 (104,'meat-fish','mutton','(^|[^a-z])(mutton|lamb)([^a-z]|$)','(masala|spice|biryani|flavou?r|cat food|dog food)'),
 (105,'meat-fish','fish','(^|[^a-z])(fish|hilsa|ilish|rui|katla|tilapia)([^a-z]|$)','(fishing|cracker|snack|masala|sauce|cat food|dog food|toy|game)')
), chosen AS (
 SELECT pi.id identity_id, r.category_slug, r.generic_slug
 FROM "ProductIdentity" pi JOIN LATERAL (
   SELECT * FROM commodity r WHERE lower(pi."canonicalName") ~ r.pattern AND lower(pi."canonicalName") !~ r.excluded ORDER BY r.priority LIMIT 1
 ) r ON true
 WHERE NOT EXISTS (SELECT 1 FROM _form_rule f WHERE lower(pi."canonicalName") ~ f.pattern)
)
UPDATE "ProductIdentity" pi SET "genericProductId"=gp.id, "updatedAt"=NOW()
FROM chosen JOIN "CategoryIdentity" ci ON ci.slug=chosen.category_slug
JOIN "GenericProduct" gp ON gp."categoryIdentityId"=ci.id AND gp.slug=chosen.generic_slug
WHERE pi.id=chosen.identity_id;

-- Replace every remaining singleton exact-title fallback with a reusable,
-- singular product-type fallback tied to its current category.
UPDATE "ProductIdentity" pi
SET "genericProductId"=fallback.id, "updatedAt"=NOW()
FROM "GenericProduct" old
JOIN "Product" p ON true
JOIN "Category" c ON c.id=p."categoryId"
JOIN _controlled_generic config ON config.category_slug=(SELECT slug FROM "CategoryIdentity" WHERE id=c."canonicalCategoryId") AND config.sort_order=900
JOIN "GenericProduct" fallback ON fallback."categoryIdentityId"=c."canonicalCategoryId" AND fallback.slug=config.slug
WHERE pi."genericProductId"=old.id AND old.slug LIKE 'auto-%' AND p."canonicalProductId"=pi.id;

-- GenericProduct is authoritative for category/subcategory placement.
UPDATE "Product" p
SET "categoryId"=target.id, "updatedAt"=NOW()
FROM "ProductIdentity" pi
JOIN "GenericProduct" gp ON gp.id=pi."genericProductId"
JOIN "Category" target ON target."canonicalCategoryId"=gp."categoryIdentityId"
WHERE p."canonicalProductId"=pi.id AND target."countryId"=p."countryId" AND p."categoryId"<>target.id;

DELETE FROM "GenericProduct" g WHERE g.slug LIKE 'auto-%' AND NOT EXISTS (SELECT 1 FROM "ProductIdentity" pi WHERE pi."genericProductId"=g.id);
