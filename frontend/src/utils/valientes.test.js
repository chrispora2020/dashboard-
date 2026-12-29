import test from 'node:test'
import assert from 'node:assert/strict'
import { leerRegistro } from './valientes.js'

test('Valientes conserva la unidad, las edades y los cumpleaños opcionales', () => {
  const pagina = leerRegistro([
    'UNIDAD BARRIO 14', 'REGISTRO DE VALIENTES', 'NOMBRE FECHA DE NACIMIENTO EDAD',
    'Ejemplo Uno — 8 años', 'Ejemplo Dos - 10 años',
    'Ejemplo Tres 15/09/2016 10 años', 'Ejemplo Cuatro — 10 años', 'Total: 4 valientes'
  ].join('\n'))
  assert.equal(pagina.unidad, 'BARRIO 14')
  assert.equal(pagina.integrantes.length, 4)
  assert.equal(pagina.total, 4)
  assert.deepEqual(pagina.integrantes[0], { nombre: 'Ejemplo Uno', nacimiento: '', edad: 8 })
  assert.equal(pagina.integrantes[2].nacimiento, '15/09/2016')
})
