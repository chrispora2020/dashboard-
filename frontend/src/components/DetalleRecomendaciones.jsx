import { formatKpi, recomendacionesPorUnidad } from '../utils/kpiMetrics'

function cobertura(real, potencial) {
  return potencial ? formatKpi(real / potencial * 100) + ' %' : '—'
}

export default function DetalleRecomendaciones({ kpi, meta, year }) {
  const filas = recomendacionesPorUnidad(kpi.personas, meta.unidades)
  return <section className="detalle-section">
    <h3>Recomendaciones por unidad</h3>
    <p>Última lista cargada · La cantidad incluye las activas y las que vencen pronto.</p>
    {filas.length ? <div style={{ overflowX: 'auto' }}>
      <table className="detalle-units detalle-recomendaciones">
        <thead><tr>
          <th scope="col">Unidad</th><th scope="col">Cantidad</th>
          <th scope="col">Potencial</th><th scope="col">Cobertura</th><th scope="col">Meta {year}</th>
        </tr></thead>
        <tbody>{filas.map(({ unidad, real, potencial }) => {
          const objetivo = meta.unidades?.[unidad]
          return <tr key={unidad}>
            <td>{unidad}</td><td><span className="detalle-count">{real}</span></td>
            <td>{potencial}</td><td>{cobertura(real, potencial)}</td>
            <td>{objetivo ? formatKpi(objetivo) + meta.unit : '—'}</td>
          </tr>
        })}</tbody>
        <tfoot><tr>
          <th scope="row">Total estaca</th><td>{kpi.real}</td><td>{kpi.potencial}</td>
          <td>{cobertura(kpi.real, kpi.potencial)}</td><td>{formatKpi(meta.meta)}{meta.unit}</td>
        </tr></tfoot>
      </table>
    </div> : <p>Sin registros por unidad.</p>}
  </section>
}
