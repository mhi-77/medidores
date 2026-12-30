-- El padrón como estaba al cerrar cada período, para mostrar qué cambió en el siguiente.
CREATE TABLE padrones (
  mes TEXT NOT NULL, -- AAAA-MM
  lote TEXT NOT NULL,
  orden INTEGER NOT NULL,
  titular TEXT NOT NULL,
  calle TEXT NOT NULL, -- '1', '2', '3', o '0' si no tiene medidor
  en_recorrida INTEGER NOT NULL,
  PRIMARY KEY (mes, lote)
);

-- Quién importó el padrón para cada período y cuándo (la última vez).
CREATE TABLE importaciones (
  mes TEXT PRIMARY KEY, -- AAAA-MM
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  importado_en INTEGER NOT NULL
);
