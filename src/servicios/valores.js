// El estado de un medidor en un período puede venir de dos lados: lo cargado en la app
// (`lectura`) y lo que trajo después la planilla de la administración (`enPlanilla`).
// Si no coinciden, la administración lo corrigió y vale el de la planilla.
export const valorFinal = (m) => m.enPlanilla ?? m.lectura?.valor ?? null

export const estaCorregida = (m) => Boolean(m.lectura) && valorFinal(m) !== m.lectura.valor

export const fotoDe = (m) => m.lectura?.foto ?? null

export const esMenor = (m) => Boolean(m.lectura) && m.anterior !== null && valorFinal(m) < m.anterior
