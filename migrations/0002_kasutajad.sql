-- Osa B: kasutajad, sisselogimine e-postilingiga, sessioonid, pildid.

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,            -- alati väiketähtedega
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);

-- Kes saab millist bändi hallata
CREATE TABLE band_members (
  band_id    INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (band_id, user_id)
);
CREATE INDEX band_members_user ON band_members(user_id);

-- Ühekordsed sisselogimislingid. Andmebaasis on ainult lingi räsi, mitte link ise.
CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,
  email      TEXT NOT NULL,
  ip         TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE INDEX login_tokens_email ON login_tokens(email, created_at);
CREATE INDEX login_tokens_ip ON login_tokens(ip, created_at);

-- Sessioonid. Küpsises on juhuslik väärtus, andmebaasis selle räsi.
CREATE TABLE sessions (
  id_hash    TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- R2-sse laaditud pildid (kulude piiramiseks ja vanade failide kustutamiseks)
CREATE TABLE images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  band_id    INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('photo', 'photo_small', 'cover')),
  r2_key     TEXT NOT NULL UNIQUE,
  bytes      INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX images_band ON images(band_id, kind);
