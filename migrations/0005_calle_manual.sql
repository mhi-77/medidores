-- La calle del medidor (medidor_calle: '1', '2', '3', o '0' si no tiene) define la recorrida.
-- calle_manual es la que elige la administración al agregar un lote que la planilla trae con 0.
-- La próxima importación borra lo elegido a mano (calle_manual y recorrida_manual).
ALTER TABLE medidores ADD COLUMN calle_manual TEXT;
