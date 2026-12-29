import axios from 'axios'
import { useEffect, useState } from 'react'
import API_BASE from '../config'
import DetallePanel from './DetallePanel'
import KPICard from './KPICard'
import { formatKpi } from '../utils/kpiMetrics'

function avance(real, total) {
  return total ? formatKpi(real * 100 / total) + ' %' : '—'
}

export default function Valientes({ periodo, resumen, metricas, token }) {
  const [abierto, setAbierto] = useState(false)
  const [detalle, setDetalle] = useState(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!abierto || !token) return
    const controller = new AbortController()
    setError(false)
    axios.get(API_BASE + '/api/valientes/detalle', {
      params: { periodo }, headers: { Authorization: 'Bearer ' + token }, signal: controller.signal
    }).then(({ data }) => setDetalle(data)).catch(() => {
      if (!controller.signal.aborted) setError(true)
    })
    return () => controller.abort()
  }, [abierto, token, periodo])

  const datos = detalle || resumen
  const abrir = () => setAbierto(true)
  return <div>
    <h2>Valientes de Primaria</h2>
    {metricas ? <KPICard {...metricas} comentario={resumen.real + ' bautizados de ' + resumen.potencial + ' · ' + resumen.pendientes + ' por verificar'} onDetalleClick={abrir} /> :
      <article className="kpi-card">
        <span className="kpi-card__eyebrow">Bautismos confirmados</span>
        <div className="kpi-card__number">{resumen?.real ?? '—'} <span>de {resumen?.potencial ?? '—'}</span></div>
        <p className="kpi-card__note">{resumen?.potencial
          ? avance(resumen.real, resumen.potencial) + ' · ' + resumen.pendientes + ' por verificar'
          : 'Sin padrón disponible'}</p>
        <button className="kpi-detail-button" onClick={abrir} disabled={!resumen}>Ver detalle</button>
      </article>}
    {abierto && datos && <DetallePanel title="Valientes de Primaria" subtitle={'Bautismos acumulados · ' + periodo}
      metrics={metricas} onClose={() => { setAbierto(false); setDetalle(null) }}>
      <section className="detalle-section" style={{ overflowX: 'auto' }}>
        <h3>Bautismos por unidad</h3>
        <p>El padrón define el potencial. La segunda lista permite verificar los bautismos hasta el cierre del período.</p>
        <table className="detalle-units">
          <thead><tr><th>Unidad</th><th>Padrón</th><th>Potencial</th><th>Bautizados</th><th>Por verificar</th><th>Avance</th></tr></thead>
          <tbody>{datos.unidades.map(u => <tr key={u.unidad}>
            <td>{u.unidad}</td><td>{u.periodo}</td><td>{u.cantidad}</td><td><span className="detalle-count">{u.real}</span></td>
            <td>{u.pendientes}</td><td>{avance(u.real, u.cantidad)}</td>
          </tr>)}</tbody>
          <tfoot><tr><th>Total</th><td /><td>{datos.potencial}</td><td>{datos.real}</td>
            <td>{datos.pendientes}</td><td>{avance(datos.real, datos.potencial)}</td></tr></tfoot>
        </table>
      </section>
      {error && <p role="alert">No se pudo consultar el registro individual.</p>}
      {detalle?.unidades.map(u => <section className="detalle-section" key={u.unidad}>
        <h3>{u.unidad}</h3>
        <table className="detalle-units">
          <thead><tr><th>Nombre</th><th>Nacimiento / cumpleaños</th><th>Edad</th><th>Estado</th></tr></thead>
          <tbody>{u.integrantes.map((r, i) => <tr key={i}>
            <td>{r.nombre}</td><td>{r.nacimiento || '—'}</td><td>{r.edad ?? '—'}</td>
            <td>{r.fecha ? 'Bautizado · ' + r.fuente + ' ' + r.fecha.split('-').reverse().join('/') : 'Por verificar'}</td>
          </tr>)}</tbody>
        </table>
      </section>)}
    </DetallePanel>}
  </div>
}
