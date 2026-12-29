from datetime import datetime, timedelta, timezone

from sqlalchemy import Column, Date, Integer, JSON, String, func

from .db import Base
from .models import AdultoRecomendacion, JovenRecomendacion, PersonaConverso
from .normalizacion import normalizar_estado_recomendacion

GRUPOS = {
    'conversos_recomendacion': PersonaConverso,
    'jovenes': JovenRecomendacion,
    'adultos': AdultoRecomendacion,
}
MONTEVIDEO = timezone(timedelta(hours=-3))


class CorteRecomendacion(Base):
    __tablename__ = 'cortes_recomendaciones'
    grupo = Column(String, primary_key=True)
    year = Column(Integer, primary_key=True)
    fecha = Column(Date, nullable=False)
    resultados = Column(JSON, nullable=False)


def calcular(db, grupo):
    modelo = GRUPOS[grupo]
    carga = db.query(func.max(modelo.created_at)).scalar()
    if not carga:
        return None
    if carga.tzinfo is None:
        carga = carga.replace(tzinfo=timezone.utc)
    fecha = carga.astimezone(MONTEVIDEO).date()
    unidades = {}
    if modelo is PersonaConverso:
        filas = db.query(modelo.unidad, modelo.estado_recomendacion_raw).filter(
            modelo.fecha_confirmacion.between(fecha.replace(month=1, day=1), fecha.replace(month=12, day=31)),
            modelo.edad_al_confirmar > 11,
        )
    else:
        filas = db.query(modelo.unidad, modelo.estado_normalizado)
    for nombre, estado in filas:
        unidad = (nombre or '').strip() or 'Sin unidad registrada'
        valores = unidades.setdefault(unidad, {'real': 0, 'potencial': 0})
        valores['potencial'] += 1
        activa = (normalizar_estado_recomendacion(estado)[0] if modelo is PersonaConverso
                  else estado in ('activa', 'vence_pronto'))
        if activa:
            valores['real'] += 1
    if unidades:
        return CorteRecomendacion(grupo=grupo, year=fecha.year, fecha=fecha, resultados=unidades)


def registrar_corte(db, grupo):
    db.flush()
    corte = calcular(db, grupo)
    if corte:
        db.merge(corte)
        db.flush()


def historial(db):
    cortes = {(c.grupo, c.year): c for c in db.query(CorteRecomendacion)}
    for grupo in GRUPOS:
        ultimo = calcular(db, grupo)
        if ultimo:
            cortes[grupo, ultimo.year] = ultimo
    respuesta = {grupo: {} for grupo in GRUPOS}
    for (grupo, year), corte in cortes.items():
        respuesta[grupo][year] = {'fecha': corte.fecha, 'unidades': corte.resultados}
    return respuesta
