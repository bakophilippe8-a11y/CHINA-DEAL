-- Align all public catalogue prices to the next multiple of 50 XOF.
-- Examples: 3,050 stays 3,050; 3,460 becomes 3,500.
UPDATE china_deal_private.products
SET price = CEIL(price::numeric / 50) * 50
WHERE price IS NOT NULL;

UPDATE china_deal_private.products AS product
SET price = CEIL((
  SELECT MAX((entry->>'saleXof')::numeric)
  FROM jsonb_array_elements(product.supplier_prices) AS entry
  WHERE entry->>'saleXof' ~ '^[0-9]+$'
) / 50) * 50
WHERE product.price IS NULL
  AND jsonb_typeof(product.supplier_prices) = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(product.supplier_prices) AS entry
    WHERE entry->>'saleXof' ~ '^[0-9]+$'
  );
