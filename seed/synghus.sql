-- Synghus testandmed osa A jaoks. Allikas: synghus.band (H:\Projektid\Veebilehed\Synghus website\index.html)
-- ja skene.info feed. Korduvkäivitus kirjutab Synghuse andmed üle.

DELETE FROM bands WHERE slug = 'synghus';

INSERT INTO bands (slug, name, tagline, bio, photo_url, photo_small, photo_alt, cover_url, feed_names, status)
VALUES (
  'synghus',
  'Synghus',
  'Eksperimentaalne doom / rituaalmetal',
  'Synghus on Silver Jaanuse ja Sten-Erik Toosi eksperimentaalse doom- ja rituaalmetali bänd.

Album „Näljatooja“ ilmus 4. novembril 2026. Seitsmes eestikeelses loos kõlavad ka elektroonika, elektriorel ja tenorsaksofon.',
  '/static/demo/synghus/band-1536.webp',
  '/static/demo/synghus/band-800.webp',
  'Synghuse bändipilt',
  '/static/demo/synghus/cover-400.webp',
  'Synghus',
  'public'
);

-- Lingid: kuulamiskohad (listen) ja jälgimine/kontakt (social)
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'Spotify', 'https://open.spotify.com/artist/5pUvKSnzZFnf4oFvnXFB1Y', 1);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'Apple Music', 'https://music.apple.com/ee/artist/synghus/1814000558', 2);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'Bandcamp', 'https://synghus.bandcamp.com/', 3);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'YouTube Music', 'https://music.youtube.com/channel/UCC2L3S4czXZgB9OSNzUCMtA', 4);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'Tidal', 'https://tidal.com/artist/60078518/u', 5);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'Deezer', 'https://www.deezer.com/artist/322898241', 6);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'listen', 'Amazon Music', 'https://music.amazon.com/artists/B0F8FSC9LV/synghus', 7);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'social', 'Instagram', 'https://www.instagram.com/synghus', 1);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'social', 'Koduleht', 'https://synghus.band/', 2);
INSERT INTO links (band_id, kind, label, url, position) VALUES ((SELECT id FROM bands WHERE slug = 'synghus'), 'social', 'E-post', 'mailto:synghus.band@gmail.com', 3);
