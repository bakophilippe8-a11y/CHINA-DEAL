-- Public catalogue prices must be a single XOF amount ending in zero.
-- Keep the original supplier price breakdown privately for traceability.
UPDATE china_deal_private.products
SET price = CEIL(price::numeric / 10) * 10
WHERE price IS NOT NULL;

UPDATE china_deal_private.products AS product
SET price = CEIL((
  SELECT MAX((entry->>'saleXof')::numeric)
  FROM jsonb_array_elements(product.supplier_prices) AS entry
  WHERE entry->>'saleXof' ~ '^[0-9]+$'
) / 10) * 10
WHERE product.price IS NULL
  AND jsonb_typeof(product.supplier_prices) = 'array'
  AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(product.supplier_prices) AS entry
    WHERE entry->>'saleXof' ~ '^[0-9]+$'
  );
