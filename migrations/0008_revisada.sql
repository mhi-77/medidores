-- Quién y cuándo dio por buena una lectura dudosa. Las marcadas antes quedan sin estos datos.
ALTER TABLE lecturas ADD COLUMN revisada_en INTEGER;
ALTER TABLE lecturas ADD COLUMN revisada_por INTEGER REFERENCES usuarios (id);
