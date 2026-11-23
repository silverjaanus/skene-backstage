-- Osa C: pood. Bändi Stripe'i konto, tooted, suurused/laoseis, toote pildid, tellimused (broneeringud).

ALTER TABLE bands ADD COLUMN stripe_account_id TEXT;
ALTER TABLE bands ADD COLUMN stripe_charges_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bands ADD COLUMN stripe_details_submitted INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX bands_stripe ON bands(stripe_account_id) WHERE stripe_account_id IS NOT NULL;

CREATE TABLE products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  band_id     INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 50 AND price_cents <= 100000),  -- 0,50 € kuni 1000 €
  active      INTEGER NOT NULL DEFAULT 0,  -- 1 = müügil
  position    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX products_band ON products(band_id, position);

-- Suurused/variandid. stock NULL = piiramatu. Saadaval = stock - reserved.
CREATE TABLE variants (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label      TEXT NOT NULL DEFAULT '',       -- nt "M"; tühi = ainult üks variant
  stock      INTEGER CHECK (stock IS NULL OR stock >= 0),
  reserved   INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  sold       INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX variants_product ON variants(product_id, position);

CREATE TABLE product_images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  band_id    INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
  r2_key     TEXT NOT NULL UNIQUE,
  bytes      INTEGER NOT NULL,
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX product_images_product ON product_images(product_id, position);

-- Tellimus = broneering kuni makseni. pending -> paid | expired | failed.
CREATE TABLE orders (
  id                TEXT PRIMARY KEY,          -- juhuslik
  band_id           INTEGER NOT NULL REFERENCES bands(id),
  product_id        INTEGER REFERENCES products(id) ON DELETE SET NULL,
  variant_id        INTEGER REFERENCES variants(id) ON DELETE SET NULL,
  product_name      TEXT NOT NULL,
  variant_label     TEXT NOT NULL DEFAULT '',
  qty               INTEGER NOT NULL CHECK (qty >= 1 AND qty <= 10),
  unit_cents        INTEGER NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'eur',
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'failed')),
  stripe_account_id TEXT NOT NULL,
  stripe_session_id TEXT UNIQUE,
  buyer_email       TEXT,
  buyer_name        TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at           TEXT
);
CREATE INDEX orders_band ON orders(band_id, created_at);
CREATE INDEX orders_pending ON orders(status, created_at);
