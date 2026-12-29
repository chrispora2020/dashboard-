import { useState } from 'react'
import { indicadores, sugerir } from '../utils/metas'
import { formatKpi } from '../utils/kpiMetrics'

const grupos = ['conversos_recomendacion', 'jovenes', 'adultos']

function resultado(dato) {
  if (!dato?.potencial) return 'Sin datos'
  return dato.real + ' / ' + dato.potencial + ' · ' + formatKpi(100 * dato.real / dato.potencial) + ' %'
}

export default function RecomendacionesUnidad({ historial, metas, year, destino, cambiar, proponer }) {
  const [grupo, setGrupo] = useState('conversos_recomendacion')
  const cortes = historial?.[grupo] || {}
  const anteriores = Object.keys(cortes).map(Number).filter(y => y >= 2026 && y < year).sort((a, b) => b - a)
  const [seleccion, setSeleccion] = useState(null)
  const anterior = anteriores.includes(seleccion) ? seleccion : anteriores[0]
  const periodos = anterior ? [anterior, year] : [year]
  const meta = metas[grupo]
  const objetivos = meta.unidades || {}
  const nombres = [...new Set([
    ...Object.keys(cortes[year]?.unidades || {}),
    ...Object.keys(cortes[anterior]?.unidades || {}),
    ...Object.keys(objetivos)
  ])].sort((a, b) => a.localeCompare(b, 'es'))

  function asignar(nombre, valor) {
    const unidades = { ...objetivos }
    if (valor === '') delete unidades[nombre]
    else unidades[nombre] = Number(valor)
    cambiar(grupo, { unidades })
  }

  return <section>
    <h2>Recomendaciones por unidad</h2>
    <label>Grupo
      <select value={grupo} onChange={e => setGrupo(e.target.value)}>
        {grupos.map(id => <option key={id} value={id}>{indicadores[id][0]}</option>)}
      </select>
    </label>
    <p>Con recomendación / potencial · Cobertura. Cada año muestra su última carga disponible.</p>
    {anteriores.length > 1 && <label>Comparar con
      <select value={anterior} onChange={e => setSeleccion(Number(e.target.value))}>
        {anteriores.map(y => <option key={y}>{y}</option>)}
      </select>
    </label>}
    {!nombres.length ? <p>Sin datos para este grupo.</p> : <div style={{ overflowX: 'auto' }}>
      <table className="detalle-units">
        <thead><tr>
          <th>Unidad</th>
          {periodos.map(y => <th key={y}>{y}<small>{cortes[y]?.fecha?.split('-').reverse().join('/')}</small></th>)}
          <th>Meta {destino} {meta.unit || '(cantidad)'}</th>
          {proponer && <th>Propuesta</th>}
        </tr></thead>
        <tbody>{nombres.map(nombre => {
          const dato = cortes[year]?.unidades[nombre]
          const previo = cortes[anterior]?.unidades[nombre]
          const valor = objetivos[nombre]
          const propuesta = sugerir(meta, dato)
          return <tr key={nombre}>
            <td>{nombre}</td>{anterior && <td>{resultado(previo)}</td>}<td>{resultado(dato)}</td>
            <td>{cambiar && nombre !== 'Sin unidad registrada'
              ? <input aria-label={'Meta de ' + nombre} type="number" min="1" max={meta.unit ? 100 : 10000000}
                  value={valor ?? ''} onChange={e => asignar(nombre, e.target.value)} />
              : valor ? valor + meta.unit : '—'}</td>
            {proponer && <td>{propuesta && nombre !== 'Sin unidad registrada'
              ? <button type="button" className="propuesta" onClick={() => asignar(nombre, propuesta)}>
                  Usar {propuesta}{meta.unit}
                </button> : 'Sin datos'}</td>}
          </tr>
        })}</tbody>
      </table>
    </div>}
  </section>
}
