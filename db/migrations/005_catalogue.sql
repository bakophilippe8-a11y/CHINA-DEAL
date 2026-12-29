CREATE TABLE IF NOT EXISTS china_deal_private.products (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  category_slug text NOT NULL CHECK (category_slug IN ('vetements-mode','chaussures','telephones-accessoires','high-tech-audiovisuel','cosmetiques-beaute')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  price bigint CHECK (price BETWEEN 0 AND 9007199254740991),
  image_path text CHECK (image_path ~ '^/assets/catalogue/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|avif)$'),
  source_ref text NOT NULL CHECK (char_length(source_ref) BETWEEN 1 AND 1000),
  published boolean NOT NULL DEFAULT false,
  updated_at bigint NOT NULL
);
ALTER TABLE china_deal_private.products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON china_deal_private.products FROM PUBLIC, anon, authenticated;
