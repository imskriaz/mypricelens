DO $$
DECLARE cat text; old_id text; new_id text;
BEGIN
  SELECT id INTO cat FROM "CategoryIdentity" WHERE slug='oil-ghee';
  FOR old_id,new_id IN SELECT 'type-a189cb9baf39647d5621','generic-olive-oil' UNION ALL SELECT 'type-f2681f5ad2e7dc560a16','generic-sunflower-oil' UNION ALL SELECT 'type-e87ffd94ee79c932acc4','generic-soyabean-oil' UNION ALL SELECT 'type-f7cd4123c7cd3300cfcc','generic-coconut-oil' UNION ALL SELECT 'type-6a861f379df5168ca33f','generic-sesame-oil' UNION ALL SELECT 'type-001d44ccbfafb4aab39d','generic-groundnut-oil' UNION ALL SELECT 'type-1122d5204eb30ec90137','generic-blended-oil'
  LOOP
    INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,active,"createdAt","updatedAt")
    SELECT new_id,cat,
      CASE old_id WHEN 'type-a189cb9baf39647d5621' THEN 'olive-oil' WHEN 'type-f2681f5ad2e7dc560a16' THEN 'sunflower-oil' WHEN 'type-e87ffd94ee79c932acc4' THEN 'soyabean-oil' WHEN 'type-f7cd4123c7cd3300cfcc' THEN 'coconut-oil' WHEN 'type-6a861f379df5168ca33f' THEN 'sesame-oil' WHEN 'type-001d44ccbfafb4aab39d' THEN 'groundnut-oil' ELSE 'blended-oil' END,
      CASE old_id WHEN 'type-a189cb9baf39647d5621' THEN 'Olive Oil' WHEN 'type-f2681f5ad2e7dc560a16' THEN 'Sunflower Oil' WHEN 'type-e87ffd94ee79c932acc4' THEN 'Soyabean Oil' WHEN 'type-f7cd4123c7cd3300cfcc' THEN 'Coconut Oil' WHEN 'type-6a861f379df5168ca33f' THEN 'Sesame Oil' WHEN 'type-001d44ccbfafb4aab39d' THEN 'Groundnut Oil' ELSE 'Blended Oil' END,
      '[]',true,NOW(),NOW()
    ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET active=true;
    UPDATE "ProductIdentity" SET "genericProductId"=new_id,"updatedAt"=NOW() WHERE "genericProductId"=old_id;
    UPDATE "GenericProduct" SET active=false,"updatedAt"=NOW() WHERE id=old_id;
  END LOOP;
END $$;
