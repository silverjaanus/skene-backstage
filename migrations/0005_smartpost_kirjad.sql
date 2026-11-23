-- Smartposti pakiautomaat (ostja kirjutab automaadi ise), kirjade kordamine harvemini
-- ja kirjade kohalejõudmise probleemid (vigane aadress).

-- Bändi Smartposti hind sentides; NULL = ei paku.
ALTER TABLE bands ADD COLUMN ship_smartpost_cents INTEGER CHECK (ship_smartpost_cents IS NULL OR (ship_smartpost_cents >= 0 AND ship_smartpost_cents <= 5000));

-- orders luuakse uuesti, sest ship_method peab lubama ka 'smartpost' (SQLite ei luba CHECK-i muuta).
-- Ükski teine tabel ei viita orders-ile.
PRAGMA defer_foreign_keys = true;

CREATE TABLE orders_new (
  id                TEXT PRIMARY KEY,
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
  paid_at           TEXT,
  ship_method       TEXT CHECK (ship_method IS NULL OR ship_method IN ('omniva', 'dpd', 'smartpost', 'pickup')),
  ship_point_id     TEXT,
  ship_point_name   TEXT,   -- automaadi nimi ja aadress ostu hetkel; Smartposti puhul ostja kirjutatud tekst
  ship_cents        INTEGER NOT NULL DEFAULT 0,
  buyer_phone       TEXT,
  shipped_at        TEXT,
  tracking          TEXT,
  -- Kirjad: NULL = saatmata, 'saadan:<aeg>' = hetkel saatmisel, 'viga' = loobutud, muidu saatmise aeg.
  band_mail_at      TEXT,
  buyer_mail_at     TEXT,
  shipped_mail_at   TEXT,
  site_origin       TEXT,
  band_mail_tries    INTEGER NOT NULL DEFAULT 0,   -- ebaõnnestunud katsed (kordus 15 min, 1 h, 4 h, 12 h, 24 h pärast)
  buyer_mail_tries   INTEGER NOT NULL DEFAULT 0,
  shipped_mail_tries INTEGER NOT NULL DEFAULT 0,
  band_mail_id      TEXT,   -- Resendi kirja id (põrke teade seotakse selle järgi tellimusega)
  buyer_mail_id     TEXT,
  shipped_mail_id   TEXT,
  buyer_problem_at  TEXT,   -- ostja kiri ei jõudnud kohale (vigane aadress või põrge)
  band_problem_at   TEXT,   -- bändi kiri ei jõudnud kohale
  notice_mail_at    TEXT,   -- bändile saadetud teade, et ostja kiri ei jõudnud kohale
  notice_mail_tries  INTEGER NOT NULL DEFAULT 0
);

INSERT INTO orders_new (id, band_id, product_id, variant_id, product_name, variant_label, qty, unit_cents, currency, status,
  stripe_account_id, stripe_session_id, buyer_email, buyer_name, created_at, updated_at, paid_at,
  ship_method, ship_point_id, ship_point_name, ship_cents, buyer_phone, shipped_at, tracking,
  band_mail_at, buyer_mail_at, shipped_mail_at, site_origin)
SELECT id, band_id, product_id, variant_id, product_name, variant_label, qty, unit_cents, currency, status,
  stripe_account_id, stripe_session_id, buyer_email, buyer_name, created_at, updated_at, paid_at,
  ship_method, ship_point_id, ship_point_name, ship_cents, buyer_phone, shipped_at, tracking,
  band_mail_at, buyer_mail_at, shipped_mail_at, site_origin
FROM orders;

DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;

CREATE INDEX orders_band ON orders(band_id, created_at);
CREATE INDEX orders_pending ON orders(status, created_at);
CREATE INDEX orders_band_paid ON orders(band_id, status, paid_at);
