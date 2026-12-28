-- Quién descargó las fotos de cada período y cuándo (la última vez).
CREATE TABLE descargas (
  mes TEXT PRIMARY KEY, -- AAAA-MM
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  descargada_en INTEGER NOT NULL
);

-- La foto que se descargó. Si no es igual a `foto`, llegó otra después y falta descargarla.
ALTER TABLE lecturas ADD COLUMN foto_descargada TEXT;

-- Cuántos medidores había para leer al cerrar: el padrón de hoy puede tener otros.
-- NULL en los períodos cerrados antes de guardar este dato.
ALTER TABLE cierres ADD COLUMN total INTEGER;
