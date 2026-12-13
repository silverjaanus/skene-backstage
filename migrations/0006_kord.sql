-- Osa E: teated („Teata probleemist"), lehe peatamine ja kuritarvituse piirangud.

-- Peatamine: põhjus (näidatakse omanikule), aeg ja olek enne peatamist (taastamisel pannakse tagasi).
ALTER TABLE bands ADD COLUMN suspended_reason TEXT;
ALTER TABLE bands ADD COLUMN suspended_at TEXT;
ALTER TABLE bands ADD COLUMN suspended_from TEXT CHECK (suspended_from IS NULL OR suspended_from IN ('draft', 'public'));

-- Ostja IP pooleliolevate ostude piiramiseks (kustutatakse 2 päeva pärast, vt cron).
ALTER TABLE orders ADD COLUMN ip TEXT;
CREATE INDEX orders_ip ON orders(ip, created_at);

-- Teated probleemidest. band_id võib olla NULL (üldine teade või kustutatud leht).
CREATE TABLE reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  band_id     INTEGER REFERENCES bands(id) ON DELETE SET NULL,
  band_slug   TEXT,                 -- aadress teate hetkel
  product_id  INTEGER,
  reason      TEXT NOT NULL CHECK (reason IN ('illegal', 'fraud', 'copyright', 'impersonation', 'other')),
  details     TEXT NOT NULL,
  email       TEXT,                 -- teataja, valikuline
  ip          TEXT,                 -- piiramiseks, kustutatakse 2 päeva pärast
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  done_at     TEXT
);
CREATE INDEX reports_status ON reports(status, created_at);
CREATE INDEX reports_ip ON reports(ip, created_at);
CREATE INDEX reports_band ON reports(band_id);
