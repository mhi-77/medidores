// El estado de un medidor en un período puede venir de dos lados: lo cargado en la app
// (`lectura`) y lo que trajo después la planilla de la administración (`enPlanilla`).
// Si no coinciden, la administración lo corrigió y vale el de la planilla.
export const valorFinal = (m) => m.enPlanilla ?? m.lectura?.valor ?? null

export const estaCorregida = (m) => Boolean(m.lectura) && valorFinal(m) !== m.lectura.valor

export const fotoDe = (m) => m.lectura?.foto ?? null

export const esMenor = (m) => consumoDe(m) < 0

const CONSUMO_ALTO = 500 // kWh: desde acá se pide revisar

// null si falta la lectura o la anterior.
export const consumoDe = (m) => (m.lectura && m.anterior !== null ? valorFinal(m) - m.anterior : null)

// Con signo: +1.250, −30.
export const conSigno = (consumo) => `${consumo < 0 ? '−' : '+'}${conMiles(Math.abs(consumo))}`

// Clase de CSS que le da el color. Vacía si es normal.
export const claseConsumo = (consumo) => (consumo === null ? '' : consumo < 0 ? 'negativo' : consumo >= CONSUMO_ALTO ? 'alto' : '')

// Puede ser un error de carga: es menor que la anterior o el consumo es muy alto.
export const esDudosa = (m) => claseConsumo(consumoDe(m)) !== ''

// Dudosa, y la administración todavía no la dio por buena.
export const paraRevisar = (m) => esDudosa(m) && !m.lectura.revisada

// Dudosa, y la administración la dio por buena.
export const estaRevisada = (m) => esDudosa(m) && m.lectura.revisada

// 12345 → 12.345. Sólo para mostrar: al escribir, copiar y exportar va sin punto.
export const conMiles = (n) => n === null || n === undefined ? n : n.toLocaleString('es-AR')
