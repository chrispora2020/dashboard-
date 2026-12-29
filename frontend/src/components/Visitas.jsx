import axios from 'axios'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import API_BASE from '../config'
import { formatKpi } from '../utils/kpiMetrics'

const grupos = { primaria: 'Primaria', mujeres: 'Mujeres Jóvenes', adultos: 'Jóvenes Adultos' }
const roles = { obispo: 'Obispo', presidente: 'Presidente de rama', consejero: 'Consejero' }
const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

function cobertura(real, total) {
  return formatKpi(100 * real / total) + ' %'
}

export default function Visitas({ plan, periodo, token, actualizar }) {
  const [mesHoy, anioHoy] = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Montevideo', month: 'numeric', year: 'numeric'
  }).format(new Date()).split('/').map(Number)
  const trimestre = Number(periodo.match(/^Q([1-4])/)?.[1])
  const inicio = trimestre ? trimestre * 3 - 2 : 1
  const fin = trimestre ? trimestre * 3 : 12
  const actual = plan.year === anioHoy ? mesHoy : plan.year < anioHoy ? 12 : 1
  const [mes, setMes] = useState(Math.min(fin, Math.max(inicio, actual)))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const unidades = Object.keys(plan.metas.visitas?.unidades || {}).sort()
  const visitas = plan.visitas || []
  const registros = visitas.filter(v => v.mes === mes && unidades.includes(v.unidad))
  const futuro = plan.year > anioHoy || (plan.year === anioHoy && mes > mesHoy)
  const total = unidades.length * 3

  async function registrar(unidad, grupo, visitante) {
    setGuardando(true)
    setError('')
    try {
      const { data } = await axios.put(API_BASE + '/api/metas/' + plan.year + '/visitas',
        { mes, unidad, grupo, visitante }, { headers: { Authorization: 'Bearer ' + token } })
      const otras = visitas.filter(v => v.mes !== mes || v.unidad !== unidad || v.grupo !== grupo)
      actualizar(visitante ? [...otras, data] : otras)
    } catch (err) {
      setError(err.response?.status === 401 ? 'Volvé a iniciar sesión para registrar visitas.'
        : 'No se pudo guardar la visita. Actualizá el tablero y volvé a intentar.')
    } finally {
      setGuardando(false)
    }
  }

  if (!total && !token) return null
  return <section className="visitas">
    <h2>Visitas del obispado y la presidencia de rama</h2>
    {!total ? <Link to="/metas">Asignar la meta a las unidades en Metas anuales</Link> : <>
      <label>Mes de seguimiento
        <select value={mes} disabled={guardando} onChange={e => setMes(Number(e.target.value))}>
          {meses.map((nombre, i) => i + 1 >= inicio && i + 1 <= fin &&
            <option key={nombre} value={i + 1}>{nombre} {plan.year}</option>)}
        </select>
      </label>
      <p>Meta mensual · Una visita a cada grupo por unidad. Puede realizarla el obispo, el presidente de rama o un consejero.</p>
      {futuro ? <p>El mes todavía no comenzó. Hay {total} visitas previstas.</p> : <>
        <div className="visitas-resumen">
          <div><strong>{cobertura(registros.length, total)}</strong> {registros.length} de {total} visitas</div>
          {Object.entries(grupos).map(([id, nombre]) => {
            const hechas = registros.filter(v => v.grupo === id).length
            return <div key={id}><strong>{nombre} · {cobertura(hechas, unidades.length)}</strong>
              {unidades.length - hechas} pendientes</div>
          })}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="detalle-units">
            <thead><tr><th>Unidad</th>{Object.values(grupos).map(g => <th key={g}>{g}</th>)}<th>Avance</th></tr></thead>
            <tbody>{unidades.map(unidad => {
              const hechas = registros.filter(v => v.unidad === unidad)
              return <tr key={unidad}><td>{unidad}</td>
                {Object.entries(grupos).map(([id, nombre]) => {
                  const valor = hechas.find(v => v.grupo === id)?.visitante || ''
                  return <td key={id} className={valor ? 'visitado' : 'pendiente'}>
                    {token ? <select disabled={guardando} aria-label={unidad + ' · ' + nombre}
                      value={valor} onChange={e => registrar(unidad, id, e.target.value)}>
                      <option value="">Pendiente</option>
                      {Object.entries(roles).map(([rol, titulo]) => <option key={rol} value={rol}>{titulo}</option>)}
                    </select> : roles[valor] || 'Pendiente'}
                  </td>
                })}
                <td>{hechas.length}/3 · {cobertura(hechas.length, 3)}</td></tr>
            })}</tbody>
          </table>
        </div>
        <p role="status">{error || (guardando ? 'Guardando…' : token && 'Elegí quién realizó la visita. Cada cambio se guarda automáticamente.')}</p>
      </>}
    </>}
  </section>
}
