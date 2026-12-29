ALTER TABLE china_deal_private.products ADD COLUMN IF NOT EXISTS supplier_prices jsonb NOT NULL DEFAULT '[]';
ALTER TABLE china_deal_private.products ADD COLUMN IF NOT EXISTS source_details jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS china_deal_private.product_images (
  product_id text NOT NULL REFERENCES china_deal_private.products(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 0 AND 3),
  image bytea NOT NULL CHECK (octet_length(image) BETWEEN 4 AND 300000),
  PRIMARY KEY (product_id,position)
);
ALTER TABLE china_deal_private.product_images ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON china_deal_private.product_images FROM PUBLIC, anon, authenticated;
