import axios from 'axios'
import { useState } from 'react'
import API_BASE from '../config'
import DetallePanel from './DetallePanel'

export default function RevisionValientes({ paginas, periodo, token, cerrar, confirmar }) {
  const [datos, setDatos] = useState(paginas)
  const [indice, setIndice] = useState(0)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const pagina = datos[indice]
  const filas = pagina.integrantes

  function editar(cambios) {
    setDatos(datos.map((p, i) => i === indice ? { ...p, ...cambios } : p))
    setError('')
  }

  function fila(pos, cambios) {
    editar({ integrantes: filas.map((r, i) => i === pos ? { ...r, ...cambios } : r) })
  }

  async function guardar() {
    const pendiente = datos.findIndex(p => !p.unidad.trim() || !p.integrantes.length ||
      p.integrantes.some(r => !r.nombre.trim() || (r.edad != null &&
        (!Number.isInteger(r.edad) || r.edad < 0 || r.edad > 17))) ||
      (p.total != null && p.total !== p.integrantes.length))
    if (pendiente >= 0) {
      setIndice(pendiente)
      setError('Revisá la unidad, los nombres, las edades y el total de la página ' + (pendiente + 1) + '.')
      return
    }
    setGuardando(true)
    try {
      const { data } = await axios.put(API_BASE + '/api/valientes/import',
        { paginas: datos.map(({ unidad, integrantes }) => ({ unidad, integrantes })) },
        { params: { periodo }, headers: { Authorization: 'Bearer ' + token } })
      confirmar(data)
    } catch (err) {
      const detalle = err.response?.data?.detail
      setError(typeof detalle === 'string' ? detalle : 'No se pudo guardar. Revisá los datos e intentá nuevamente.')
    } finally {
      setGuardando(false)
    }
  }

  return <DetallePanel title="Valientes de Primaria" subtitle={'Revisión · ' + periodo} mostrarPie={false}
    onClose={() => { if (!guardando) cerrar() }}>
    <fieldset className="revision-valientes" disabled={guardando}>
      <label>Página <select value={indice} onChange={e => setIndice(Number(e.target.value))}>
        {datos.map((p, i) => <option key={i} value={i}>{i + 1} de {datos.length} · {p.unidad || 'Revisar unidad'}</option>)}
      </select></label>
      <div className="revision-columnas">
        <img src={pagina.imagen} alt={'Página ' + (indice + 1) + ' del registro'} />
        <div>
          <label>Unidad <input maxLength={160} value={pagina.unidad} onChange={e => editar({ unidad: e.target.value })} /></label>
          <p>{filas.length} filas leídas · <label>Total impreso <input type="number" min="0"
            value={pagina.total ?? ''} onChange={e => editar({ total: e.target.value === '' ? null : Number(e.target.value) })} /></label></p>
          {pagina.total != null && pagina.total !== filas.length && <p role="alert">La cantidad de filas difiere del total. Compará con la página.</p>}
          <table className="detalle-units">
            <thead><tr><th>Nombre</th><th>Cumpleaños</th><th>Edad</th><th /></tr></thead>
            <tbody>{filas.map((r, i) => <tr key={i}>
              <td><input aria-label={'Nombre ' + (i + 1)} maxLength={160} value={r.nombre} onChange={e => fila(i, { nombre: e.target.value })} /></td>
              <td><input aria-label={'Cumpleaños ' + (i + 1)} maxLength={60} value={r.nacimiento} onChange={e => fila(i, { nacimiento: e.target.value })} /></td>
              <td><input aria-label={'Edad ' + (i + 1)} type="number" min="0" max="17" value={r.edad ?? ''}
                onChange={e => fila(i, { edad: e.target.value === '' ? null : Number(e.target.value) })} /></td>
              <td><button aria-label={'Quitar fila ' + (i + 1)} onClick={() => editar({ integrantes: filas.filter((_, n) => n !== i) })}>×</button></td>
            </tr>)}</tbody>
          </table>
          <button onClick={() => editar({ integrantes: [...filas, { nombre: '', nacimiento: '', edad: null }] })}>Agregar fila</button>
        </div>
      </div>
      <p>Se actualizarán las unidades incluidas en las {datos.length} páginas para {periodo}. Revisá los datos antes de confirmar.</p>
      {error && <p role="alert">{error}</p>}
      <button onClick={cerrar}>Cancelar</button>
      {indice < datos.length - 1 ? <button onClick={() => setIndice(indice + 1)}>Página siguiente</button> :
        <button onClick={guardar}>{guardando ? 'Guardando…' : 'Confirmar importación'}</button>}
    </fieldset>
  </DetallePanel>
}
