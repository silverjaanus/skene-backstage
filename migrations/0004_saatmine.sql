-- Osa D: saatmine (pakiautomaadid) ja tellimuste käsitlus.

-- Bändi saatmisvalikud. Hind sentides; NULL = seda viisi ei pakuta. 0 = tasuta.
ALTER TABLE bands ADD COLUMN ship_omniva_cents INTEGER CHECK (ship_omniva_cents IS NULL OR (ship_omniva_cents >= 0 AND ship_omniva_cents <= 5000));
ALTER TABLE bands ADD COLUMN ship_dpd_cents INTEGER CHECK (ship_dpd_cents IS NULL OR (ship_dpd_cents >= 0 AND ship_dpd_cents <= 5000));
ALTER TABLE bands ADD COLUMN ship_pickup INTEGER NOT NULL DEFAULT 0;  -- 1 = kättesaamine kokkuleppel (nt kontserdil), tasuta

-- Tellimuse saatmisandmed (kirjutatakse ostu alustamisel) ja käsitlus.
ALTER TABLE orders ADD COLUMN ship_method TEXT CHECK (ship_method IS NULL OR ship_method IN ('omniva', 'dpd', 'pickup'));
ALTER TABLE orders ADD COLUMN ship_point_id TEXT;
ALTER TABLE orders ADD COLUMN ship_point_name TEXT;   -- automaadi nimi ja aadress ostu hetkel
ALTER TABLE orders ADD COLUMN ship_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN buyer_phone TEXT;       -- pakiautomaat saadab koodi SMS-iga
ALTER TABLE orders ADD COLUMN shipped_at TEXT;
ALTER TABLE orders ADD COLUMN tracking TEXT;          -- jälgimiskood (valikuline)
-- Kirjad: NULL = saatmata, 'saadan:<aeg>' = hetkel saatmisel, muidu saatmise aeg.
ALTER TABLE orders ADD COLUMN band_mail_at TEXT;
ALTER TABLE orders ADD COLUMN buyer_mail_at TEXT;
ALTER TABLE orders ADD COLUMN shipped_mail_at TEXT;
ALTER TABLE orders ADD COLUMN site_origin TEXT;       -- aadress, kust ost tehti (kirjade lingid: testaadress või päris)

CREATE INDEX orders_band_paid ON orders(band_id, status, paid_at);
