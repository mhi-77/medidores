CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY,
  usuario TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('lector', 'admin')),
  clave TEXT NOT NULL, -- iteraciones:sal:hash, nunca la contraseña
  activo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE sesiones (
  token TEXT PRIMARY KEY, -- hash del token que guarda la cookie
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  vence INTEGER NOT NULL
);

-- Intentos fallidos de ingreso, para frenar a quien prueba contraseñas.
CREATE TABLE intentos (
  clave TEXT PRIMARY KEY,
  fallos INTEGER NOT NULL,
  vence INTEGER NOT NULL
);

-- El lote identifica al medidor: el número de socio se repite o falta.
CREATE TABLE medidores (
  lote TEXT PRIMARY KEY,
  orden INTEGER NOT NULL,
  hilera TEXT NOT NULL DEFAULT '',
  frente_calle TEXT NOT NULL DEFAULT '',
  medidor_calle TEXT NOT NULL DEFAULT '',
  socio TEXT NOT NULL DEFAULT '',
  titular TEXT NOT NULL DEFAULT '',
  anterior_inicial INTEGER, -- sólo se usa hasta que haya una lectura de un mes previo
  en_recorrida INTEGER NOT NULL DEFAULT 1, -- 0: lote sin medidor, no se visita
  activo INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE lecturas (
  lote TEXT NOT NULL REFERENCES medidores (lote),
  mes TEXT NOT NULL, -- AAAA-MM
  valor INTEGER NOT NULL,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  tomada_en INTEGER NOT NULL,
  foto TEXT,
  sin_foto TEXT, -- motivo, cuando no hay foto
  revisada INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (lote, mes)
);

CREATE TABLE cierres (
  mes TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
  cerrado_en INTEGER NOT NULL
);
