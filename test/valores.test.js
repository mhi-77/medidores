import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paraRevisar } from '../src/servicios/valores.js'

test('van a revisar las lecturas menores que la anterior y los consumos de 500 o más', () => {
  const con = (valor, resto = {}) => paraRevisar({ anterior: 1000, enPlanilla: null, lectura: { valor, revisada: false }, ...resto })
  assert.deepEqual([999, 1000, 1499, 1500].map((v) => con(v)), [true, false, false, true])
  assert.equal(con(1500, { lectura: { valor: 1500, revisada: true } }), false)
  assert.equal(con(1500, { enPlanilla: 1100 }), false) // vale lo corregido en la planilla
  assert.equal(con(1500, { anterior: null }), false)
  assert.equal(con(0, { lectura: null }), false)
})
