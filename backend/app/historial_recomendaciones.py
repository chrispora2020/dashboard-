from datetime import datetime, timedelta, timezone

from sqlalchemy import Column, Date, Integer, JSON, String, func

from .db import Base
from .periodos_listas import consulta, archivos_por_periodo
from .models import AdultoRecomendacion, JovenRecomendacion, PersonaConverso
from .normalizacion import normalizar_estado_recomendacion

GRUPOS = {
    'conversos_recomendacion': PersonaConverso,
    'jovenes': JovenRecomendacion,
    'adultos': AdultoRecomendacion,
}
MONTEVIDEO = timezone(timedelta(hours=-3))


class CierreBautismos(Base):
    __tablename__ = 'cierres_bautismos'
    year = Column(Integer, primary_key=True)
    unidades = Column(JSON, nullable=False)


def guardar_bautismos(db):
    persona = PersonaConverso
    anio = func.extract('year', persona.fecha_confirmacion)
    conteos = db.query(anio, persona.unidad, func.count()).filter(
        persona.fecha_confirmacion >= datetime(2026, 1, 1).date()
    ).group_by(anio, persona.unidad)
    cierres = {}
    for year, nombre, cantidad in conteos:
        unidad = (nombre or '').strip() or 'Sin unidad registrada'
        unidades = cierres.setdefault(int(year), {})
        unidades[unidad] = unidades.get(unidad, 0) + cantidad
    for year, unidades in cierres.items():
        db.merge(CierreBautismos(year=year, unidades=unidades))
    db.flush()


class CorteRecomendacion(Base):
    __tablename__ = 'cortes_recomendaciones'
    grupo = Column(String, primary_key=True)
    year = Column(Integer, primary_key=True)
    fecha = Column(Date, nullable=False)
    resultados = Column(JSON, nullable=False)


def calcular(db, grupo, periodo=None):
    modelo = GRUPOS[grupo]
    if modelo is PersonaConverso:
        filas = db.query(modelo)
    else:
        archivos = archivos_por_periodo(db, modelo)
        if not archivos:
            return None
        periodo = periodo[:4] if periodo else max(archivos)[:4]
        filas = consulta(db, modelo, periodo)
    carga = filas.with_entities(func.max(modelo.created_at)).scalar()
    if not carga:
        return None
    if carga.tzinfo is None:
        carga = carga.replace(tzinfo=timezone.utc)
    fecha = carga.astimezone(MONTEVIDEO).date()
    year = int(periodo[:4]) if periodo else fecha.year
    unidades = {}
    if modelo is PersonaConverso:
        filas = db.query(modelo.unidad, modelo.estado_recomendacion_raw).filter(
            modelo.fecha_confirmacion.between(datetime(year, 1, 1).date(), datetime(year, 12, 31).date()),
            modelo.edad_al_confirmar > 11,
        )
    else:
        filas = filas.with_entities(modelo.unidad, modelo.estado_normalizado)
    for nombre, estado in filas:
        unidad = (nombre or '').strip() or 'Sin unidad registrada'
        valores = unidades.setdefault(unidad, {'real': 0, 'potencial': 0})
        valores['potencial'] += 1
        activa = (normalizar_estado_recomendacion(estado)[0] if modelo is PersonaConverso
                  else estado in ('activa', 'vence_pronto'))
        if activa:
            valores['real'] += 1
    if unidades:
        return CorteRecomendacion(grupo=grupo, year=year, fecha=fecha, resultados=unidades)


def registrar_corte(db, grupo, periodo=None):
    db.flush()
    if grupo == 'conversos_recomendacion':
        guardar_bautismos(db)
    corte = calcular(db, grupo, periodo)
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
