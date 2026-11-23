-- Skene Backstage: bändid ja nende lingid (osa A).
-- Kasutajad, pildid R2-s, tooted, laoseis ja tellimused lisanduvad osades B–D eraldi migratsioonidena.

CREATE TABLE bands (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT NOT NULL UNIQUE,                 -- alamdomeen: synghus -> synghus.skene.info
  name        TEXT NOT NULL,                        -- kuvatav nimi
  tagline     TEXT,                                 -- lühike rida nime all (žanr vms)
  bio         TEXT,                                 -- tutvustus, lõigud eraldatud tühja reaga
  city        TEXT,
  photo_url   TEXT,                                 -- põhipilt (laius ~1536 px)
  photo_small TEXT,                                 -- sama pilt mobiilile (~800 px)
  photo_alt   TEXT,
  cover_url   TEXT,                                 -- esiletõstetud reliisi kaas
  feed_names  TEXT,                                 -- nimed, mille järgi skene.info feedist kontserte otsida (koma), tühi = name
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'public', 'suspended')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE links (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  band_id   INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('listen', 'social')),  -- listen = kuulamiskoht, social = jälgi/kontakt
  label     TEXT NOT NULL,                        -- Spotify, Bandcamp, Instagram ...
  url       TEXT NOT NULL,                        -- ainult https:// või mailto:
  position  INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX links_band ON links(band_id, kind, position);
