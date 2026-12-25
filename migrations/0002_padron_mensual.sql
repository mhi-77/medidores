-- Estados que vienen de la planilla de la administración. Se guarda el del mes previo a
-- cada recorrida y le gana a la lectura de la app, porque puede estar corregido.
CREATE TABLE estados (
  lote TEXT NOT NULL REFERENCES medidores (lote),
  mes TEXT NOT NULL, -- AAAA-MM
  valor INTEGER NOT NULL,
  PRIMARY KEY (lote, mes)
);

INSERT INTO estados (lote, mes, valor)
SELECT lote, '2026-11', anterior_inicial FROM medidores WHERE anterior_inicial IS NOT NULL;

ALTER TABLE medidores DROP COLUMN anterior_inicial;

-- en_recorrida lo calcula cada importación; recorrida_manual es lo elegido con la tilde
-- (NULL: no se tocó) y manda sobre lo calculado.
ALTER TABLE medidores ADD COLUMN recorrida_manual INTEGER;
