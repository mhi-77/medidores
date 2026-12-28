-- El período que se está cargando. Lo habilita la administración: no depende de la fecha.
CREATE TABLE periodo (
  id INTEGER PRIMARY KEY CHECK (id = 1), -- una sola fila
  mes TEXT NOT NULL -- AAAA-MM
);
