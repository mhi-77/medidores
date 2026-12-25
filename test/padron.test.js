import assert from 'node:assert/strict'
import { test } from 'node:test'
import { interpretarPadron } from '../src/servicios/padron.js'

const TITULOS = ['N° LOTE N°medidor', 'HILERA (N a S)', 'Fte a Calle', 'Medidor a Calle', 'N° SOCIO 1', 'TITULAR 1']

test('reconoce las columnas del club aunque haya un título arriba', () => {
  const { medidores, errores, conAnterior } = interpretarPadron([
    ['Padrón de medidores'],
    TITULOS,
    [1, 'A', 1, 1, 918, 'Socio  Uno '],
    ['129 a', 'C', 2, 0, 'x', 'Socio Dos'],
    [null, null, null, null, null, null],
  ])
  assert.deepEqual(errores, [])
  assert.equal(conAnterior, false)
  assert.deepEqual(medidores, [
    { lote: '1', hilera: 'A', frenteCalle: '1', medidorCalle: '1', socio: '918', titular: 'Socio Uno', anterior: null },
    { lote: '129 A', hilera: 'C', frenteCalle: '2', medidorCalle: '0', socio: 'x', titular: 'Socio Dos', anterior: null },
  ])
})

test('avisa lotes repetidos, faltantes y lecturas que no son números', () => {
  const { errores } = interpretarPadron([
    [...TITULOS, 'Lectura anterior'],
    [1, 'A', 1, 1, 1, 'Uno', 100],
    [1, 'A', 1, 1, 2, 'Dos', '12,5'],
    ['', 'A', 1, 1, 3, 'Tres', 5],
  ])
  assert.equal(errores.length, 3)
})

test('sin encabezados conocidos, lo dice', () => {
  assert.throws(() => interpretarPadron([['a', 'b']]), /No encontré/)
})
