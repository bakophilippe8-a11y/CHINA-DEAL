ALTER TABLE china_deal_private.orders ADD COLUMN IF NOT EXISTS request_key text;
ALTER TABLE china_deal_private.orders ADD COLUMN IF NOT EXISTS request_hash text;
ALTER TABLE china_deal_private.orders ADD COLUMN IF NOT EXISTS delivery_address jsonb;
ALTER TABLE china_deal_private.orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE china_deal_private.orders ADD CONSTRAINT orders_status_check CHECK
  (status IN ('en_attente','confirmee','fournisseur','usine','en_transit','arrivee_burkina','livree','annulee'));
CREATE UNIQUE INDEX IF NOT EXISTS orders_request_key_idx ON china_deal_private.orders(client_id,request_key)
  WHERE request_key IS NOT NULL;
