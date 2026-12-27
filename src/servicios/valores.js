// El estado de un medidor en un período puede venir de dos lados: lo cargado en la app
// (`lectura`) y lo que trajo después la planilla de la administración (`enPlanilla`).
// Si no coinciden, la administración lo corrigió y vale el de la planilla.
export const valorFinal = (m) => m.enPlanilla ?? m.lectura?.valor ?? null

export const estaCorregida = (m) => Boolean(m.lectura) && valorFinal(m) !== m.lectura.valor

export const fotoDe = (m) => m.lectura?.foto ?? null

export const esMenor = (m) => Boolean(m.lectura) && m.anterior !== null && valorFinal(m) < m.anterior

export const CONSUMO_ALTO = 500 // kWh: desde acá se pide revisar

// Puede ser un error de carga: es menor que la anterior o el consumo es muy alto.
export const esDudosa = (m) => esMenor(m) || (Boolean(m.lectura) && m.anterior !== null && valorFinal(m) - m.anterior >= CONSUMO_ALTO)

// Dudosa, y la administración todavía no la dio por buena.
export const paraRevisar = (m) => esDudosa(m) && !m.lectura.revisada

// 12345 → 12.345. Sólo para mostrar: al escribir, copiar y exportar va sin punto.
export const conMiles = (n) => n === null || n === undefined ? n : n.toLocaleString('es-AR')
