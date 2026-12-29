import re
from datetime import date, datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import func

from .models import PdfFile

MONTEVIDEO = timezone(timedelta(hours=-3))


def normalizar(periodo):
    if periodo is None:
        return str(datetime.now(MONTEVIDEO).year)
    texto = periodo.strip()
    if re.fullmatch(r'Q[1-4] 20\d\d', texto):
        texto = texto[3:] + '-' + texto[:2]
    if not re.fullmatch(r'20\d\d(-Q[1-4])?', texto):
        raise HTTPException(400, 'Seleccione un año o trimestre válido.')
    return texto


def limites(periodo):
    periodo = normalizar(periodo)
    year = int(periodo[:4])
    q = int(periodo[-1]) if '-' in periodo else None
    inicio = date(year, 3 * q - 2 if q else 1, 1)
    fin = date(year, 3 * q + 1, 1) if q and q < 4 else date(year + 1, 1, 1)
    return inicio, fin


def opciones(periodo):
    periodo = normalizar(periodo)
    if '-' in periodo:
        return [periodo, periodo[-2:] + ' ' + periodo[:4]]
    return [periodo] + [p for q in range(4, 0, -1) for p in (f'{periodo}-Q{q}', f'Q{q} {periodo}')]


def archivos_por_periodo(db, modelo):
    fechas = db.query(modelo.archivo_fuente_id.label('id'), func.max(modelo.created_at).label('fecha')
                      ).group_by(modelo.archivo_fuente_id).subquery()
    fuentes = db.query(fechas.c.id, fechas.c.fecha, PdfFile.file_metadata).outerjoin(
        PdfFile, fechas.c.id == PdfFile.id)
    archivos = {}
    for archivo_id, fecha, metadata in fuentes:
        periodo = (metadata or {}).get('periodo')
        if not periodo:
            if fecha.tzinfo is None:
                fecha = fecha.replace(tzinfo=timezone.utc)
            fecha = fecha.astimezone(MONTEVIDEO)
            periodo = f'{fecha.year}-Q{(fecha.month - 1) // 3 + 1}'
        archivos.setdefault(periodo, []).append(archivo_id)
    return archivos


def consulta(db, modelo, periodo=None, exacto=False):
    archivos = archivos_por_periodo(db, modelo)
    if periodo is None:
        periodo = max(archivos, default='', key=lambda p: (p[:4], '-' not in p, p))
    elif not exacto:
        periodo = next((p for p in opciones(periodo) if p in archivos), '')
    ids = archivos.get(periodo, [])
    filtro = modelo.archivo_fuente_id.in_(ids)
    if None in ids:
        filtro = filtro | modelo.archivo_fuente_id.is_(None)
    return db.query(modelo).filter(filtro)

