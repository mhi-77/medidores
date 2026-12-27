-- Si se corrige sólo el número, tomada_en y usuario_id siguen diciendo cuándo y quién leyó el
-- medidor: de ahí salen los días de consumo. La corrección se anota aparte.
ALTER TABLE lecturas ADD COLUMN corregida_en INTEGER;
ALTER TABLE lecturas ADD COLUMN corregida_por INTEGER REFERENCES usuarios (id);
