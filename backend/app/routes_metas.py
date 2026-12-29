import os
import secrets
from datetime import date
from typing import Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, SecretStr, conint, constr, root_validator
from sqlalchemy import Column, Integer, JSON, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import Base, get_db
from .models import PersonaConverso
from .historial_recomendaciones import GRUPOS, historial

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


class Meta(BaseModel):
    unit: Literal['', '%']
    meta: Cantidad
    base: Optional[Cantidad] = None
    unidades: Dict[constr(strip_whitespace=True, min_length=1, max_length=200), Cantidad] = {}


class Acceso(BaseModel):
    clave: SecretStr


class Plan(Acceso):
    version: conint(strict=True, ge=0)
    metas: Dict[str, Meta]
    unidades: Dict[constr(strip_whitespace=True, min_length=1, max_length=200), Cantidad]

    @root_validator(skip_on_failure=True)
    def validar(cls, values):
        metas = values['metas']
        if set(metas) != INDICADORES:
            raise ValueError('Revise los indicadores.')
        for key, item in metas.items():
            if item.unidades and key not in GRUPOS:
                raise ValueError('Indicador sin metas de recomendación por unidad.')
            if item.unit and any(valor > 100 for valor in item.unidades.values()):
                raise ValueError('El porcentaje por unidad supera el 100 %.')
            if item.unit and item.meta > 100:
                raise ValueError('El porcentaje máximo es 100.')
            if bool(item.base) != bool(item.unit and key in BASE_MANUAL):
                raise ValueError('Revise la base del porcentaje.')
        return values


@router.post('/acceso')
def validar_presidencia(body: Acceso):
    clave = os.getenv('METAS_PRESIDENCIA_CLAVE')
    if not clave:
        raise HTTPException(503, 'Falta configurar METAS_PRESIDENCIA_CLAVE en el servidor.')
    if not secrets.compare_digest(clave.encode(), body.clave.get_secret_value().encode()):
        raise HTTPException(403, 'Clave de Presidencia incorrecta.')
    return {'ok': True}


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
    return dict(version=plan.version if plan else 0, metas=plan.metas if plan else {},
                unidades=plan.unidades if plan else {}, reales=reales, historial=historial(db))


@router.put('/{year}')
def guardar(body: Plan, year: int = Path(..., ge=2000, le=2100), db: Session = Depends(get_db)):
    validar_presidencia(body)
    datos = body.dict(exclude={'clave'})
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
