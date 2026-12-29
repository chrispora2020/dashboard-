from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from . import db
from .models import AppSetting
from .periodos_listas import normalizar, opciones

router = APIRouter()

MINISTERING_TEXT_KEY = 'ministering_interviews_raw_text'


class MinisteringPayload(BaseModel):
    text: str = ''


@router.get('/ministering')
def get_ministering_text(session: Session = Depends(db.get_db), periodo: str = None):
    keys = [MINISTERING_TEXT_KEY + ':' + p for p in opciones(periodo)]
    if periodo is None or normalizar(periodo) == '2026':
        keys.append(MINISTERING_TEXT_KEY)
    settings = session.query(AppSetting).filter(AppSetting.key.in_(keys))
    valores = {s.key: s.value for s in settings}
    return {'text': next((valores[k] for k in keys if k in valores), '')}


@router.post('/ministering')
def save_ministering_text(payload: MinisteringPayload, session: Session = Depends(db.get_db), periodo: str = None):
    key = MINISTERING_TEXT_KEY + ':' + normalizar(periodo)
    session.merge(AppSetting(key=key, value=payload.text or ''))
    session.commit()
    return {'ok': True, 'text': payload.text or ''}
