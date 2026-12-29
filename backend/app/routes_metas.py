from datetime import date
from typing import Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, confloat, conint, constr, root_validator
from sqlalchemy import Column, Integer, JSON, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import Base, get_db
from .models import PersonaConverso
from .sesion_presidencia import exigir_presidencia
from .historial_recomendaciones import CierreBautismos, GRUPOS, MONTEVIDEO, historial
from datetime import datetime
from sqlalchemy import String

router = APIRouter(prefix='/metas')
INDICADORES = {
    'bautismos_conversos', 'conversos_recomendacion', 'conversos_ordenados',
    'jovenes', 'adultos', 'misioneros', 'asistencia', 'ministracion',
}
BASE_MANUAL = {'bautismos_conversos', 'misioneros', 'asistencia'}
Cantidad = conint(strict=True, gt=0, le=10000000)


class PlanAnual(Base):
    __tablename__ = 'metas_anuales'
    year = Column(Integer, primary_key=True)
    version = Column(Integer, nullable=False)
    metas = Column(JSON, nullable=False)
    unidades = Column(JSON, nullable=False)


class VisitaMensual(Base):
    __tablename__ = 'visitas_mensuales'
    year = Column(Integer, primary_key=True)
    mes = Column(Integer, primary_key=True)
    unidad = Column(String, primary_key=True)
    grupo = Column(String, primary_key=True)
    visitante = Column(String, nullable=False)


class RegistroVisita(BaseModel):
    mes: conint(strict=True, ge=1, le=12)
    unidad: constr(strip_whitespace=True, min_length=1, max_length=200)
    grupo: Literal['primaria', 'mujeres', 'adultos']
    visitante: Literal['', 'realizada', 'obispo', 'presidente', 'consejero']


class Meta(BaseModel):
    aumentos: Dict[constr(strip_whitespace=True, min_length=1, max_length=200), confloat(ge=0, le=100)] = {}
    unit: Literal['', '%']
    meta: Cantidad
    base: Optional[Cantidad] = None
    unidades: Dict[constr(strip_whitespace=True, min_length=1, max_length=200), Cantidad] = {}


class Plan(BaseModel):
    version: conint(strict=True, ge=0)
    metas: Dict[str, Meta]
    unidades: Dict[constr(strip_whitespace=True, min_length=1, max_length=200), Cantidad]

    @root_validator(skip_on_failure=True)
    def validar(cls, values):
        metas = values['metas']
        if set(metas) - {'visitas', 'valientes'} != INDICADORES:
            raise ValueError('Revise los indicadores.')
        for key, item in metas.items():
            if key == 'visitas':
                if item.unit != '%' or item.meta != 100 or any(v != 100 for v in item.unidades.values()):
                    raise ValueError('Cada unidad debe cubrir los tres grupos cada mes.')
            elif item.unidades and key not in GRUPOS:
                raise ValueError('Indicador sin metas de recomendación por unidad.')
            if item.unit and any(valor > 100 for valor in item.unidades.values()):
                raise ValueError('El porcentaje por unidad supera el 100 %.')
            if item.unit and item.meta > 100:
                raise ValueError('El porcentaje máximo es 100.')
            if bool(item.base) != bool(item.unit and key in BASE_MANUAL):
                raise ValueError('Revise la base del porcentaje.')
        return values


@router.get('/{year}')
def consultar(year: int = Path(..., ge=2000, le=2100), db: Session = Depends(get_db)):
    plan = db.get(PlanAnual, year)
    persona = PersonaConverso
    conteos = db.query(persona.unidad, func.count()).filter(
        persona.fecha_confirmacion.between(date(year, 1, 1), date(year, 12, 31))
    ).group_by(persona.unidad)
    reales = {}
    for nombre, cantidad in conteos:
        unidad = (nombre or '').strip() or 'Sin unidad registrada'
        reales[unidad] = reales.get(unidad, 0) + cantidad
    if not reales:
        cierre = db.get(CierreBautismos, year)
        if cierre:
            reales = cierre.unidades
    visitas = [dict(mes=v.mes, unidad=v.unidad, grupo=v.grupo, visitante=v.visitante)
               for v in db.query(VisitaMensual).filter_by(year=year)]
    return dict(version=plan.version if plan else 0, metas=plan.metas if plan else {}, visitas=visitas,
                unidades=plan.unidades if plan else {}, reales=reales, historial=historial(db))


@router.put('/{year}', dependencies=[Depends(exigir_presidencia)])
def guardar(body: Plan, year: int = Path(..., ge=2000, le=2100), db: Session = Depends(get_db)):
    datos = body.dict()
    datos['version'] += 1
    conflicto = HTTPException(409, 'Otra persona modificó las metas. Recargue la página.')
    try:
        if body.version == 0:
            db.add(PlanAnual(year=year, **datos))
        else:
            updated = db.query(PlanAnual).filter_by(year=year, version=body.version).update(datos)
            if not updated:
                db.rollback()
                raise conflicto
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflicto
    return {'version': datos['version']}


@router.put('/{year}/visitas', dependencies=[Depends(exigir_presidencia)])
def registrar_visita(body: RegistroVisita, year: int = Path(..., ge=2026, le=2100),
                     db: Session = Depends(get_db)):
    hoy = datetime.now(MONTEVIDEO)
    if (year, body.mes) > (hoy.year, hoy.month):
        raise HTTPException(422, 'El mes todavía no comenzó.')
    plan = db.get(PlanAnual, year)
    if not plan or body.unidad not in plan.metas.get('visitas', {}).get('unidades', {}):
        raise HTTPException(409, 'Revisá las unidades asignadas en Metas anuales.')
    clave = dict(year=year, mes=body.mes, unidad=body.unidad, grupo=body.grupo)
    if body.visitante:
        db.merge(VisitaMensual(**clave, visitante=body.visitante))
    else:
        db.query(VisitaMensual).filter_by(**clave).delete()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'Otra persona registró esta visita. Actualizá el tablero.')
    return body
