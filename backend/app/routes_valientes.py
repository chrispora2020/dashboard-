import io
import re
from collections import Counter
from datetime import datetime
from typing import Optional

import pandas as pd
import pdfplumber

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, conint, conlist, constr
from sqlalchemy import Column, Date, JSON, String
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .db import Base, get_db
from .columnas_listas import mapear_conversos, normalizar_encabezado
from .periodos_listas import MONTEVIDEO, limites, normalizar, opciones
from .routes_conversos import _leer_pdf_conversos, leer_fecha
from .sesion_presidencia import exigir_presidencia

router = APIRouter(prefix='/valientes', tags=['Primaria'])


class RegistroValientes(Base):
    __tablename__ = 'valientes_primaria'
    periodo = Column(String, primary_key=True)
    clave = Column(String, primary_key=True)
    unidad = Column(String, nullable=False)
    integrantes = Column(JSON, nullable=False)


class BautismoValiente(Base):
    __tablename__ = 'bautismos_valientes'
    anio = Column(String, primary_key=True)
    unidad = Column(String, primary_key=True)
    nombre = Column(String, primary_key=True)
    fecha = Column(Date, nullable=False)
    fuente = Column(String, nullable=False)


def identidad(unidad, nombre):
    if nombre.count(',') == 1:
        apellidos, nombres = nombre.split(',')
        nombre = nombres + ' ' + apellidos
    return normalizar_encabezado(unidad), normalizar_encabezado(nombre)


class Integrante(BaseModel):
    nombre: constr(strip_whitespace=True, min_length=1, max_length=160)
    edad: Optional[conint(strict=True, ge=0, le=17)] = None
    nacimiento: constr(strip_whitespace=True, max_length=60) = ''


class Pagina(BaseModel):
    unidad: constr(strip_whitespace=True, min_length=1, max_length=160)
    integrantes: conlist(Integrante, min_items=1, max_items=250)


class Importacion(BaseModel):
    paginas: conlist(Pagina, min_items=1, max_items=100)


def padron(db, periodo):
    periodo = normalizar(periodo)
    prioridades = opciones(periodo)
    if '-' in periodo:
        prioridades.append(periodo[:4])
        prioridades.extend(f'{periodo[:4]}-Q{q}' for q in range(int(periodo[-1]) - 1, 0, -1))
    filas = db.query(RegistroValientes).filter(RegistroValientes.periodo.in_(prioridades))
    por_unidad = {}
    for fila in sorted(filas, key=lambda f: prioridades.index(f.periodo)):
        if fila.clave in por_unidad:
            continue
        por_unidad[fila.clave] = fila
    return list(por_unidad.values())


def consultar(db, periodo, detalle=False):
    inicio, fin = limites(periodo)
    marcas = {(b.unidad, b.nombre): b for b in db.query(BautismoValiente).filter(
        BautismoValiente.anio == str(inicio.year), BautismoValiente.fecha < fin)}
    filas = padron(db, periodo)
    frecuencias = Counter(identidad(f.unidad, n['nombre']) for f in filas for n in f.integrantes)
    unidades = []
    for fila in filas:
        integrantes = []
        for n in fila.integrantes:
            clave = identidad(fila.unidad, n['nombre'])
            marca = marcas.get(clave) if frecuencias[clave] == 1 else None
            integrantes.append(dict(n, fecha=marca.fecha if marca else None, fuente=marca.fuente if marca else None))
        real = sum(n['fecha'] is not None for n in integrantes)
        datos = dict(unidad=fila.unidad, cantidad=len(integrantes), periodo=fila.periodo,
                     real=real, pendientes=len(integrantes) - real)
        if detalle:
            datos['integrantes'] = integrantes
        unidades.append(datos)
    unidades.sort(key=lambda u: (-u['cantidad'], u['unidad']))
    potencial = sum(u['cantidad'] for u in unidades)
    real = sum(u['real'] for u in unidades)
    return dict(real=real, potencial=potencial, pendientes=potencial - real, unidades=unidades)


def leer_bautismos(archivo, contenido):
    buffer = io.BytesIO(contenido)
    if archivo.endswith('.pdf'):
        with pdfplumber.open(buffer) as pdf:
            tabla = _leer_pdf_conversos(pdf)
    elif archivo.endswith('.csv'):
        tabla = pd.read_csv(buffer, sep=None, engine='python', encoding='utf-8-sig')
    elif archivo.endswith('.xlsx'):
        tabla = pd.read_excel(buffer)
    else:
        raise ValueError('Usá un PDF con tabla, CSV o XLSX.')
    columnas = mapear_conversos(tabla.columns)
    for columna in tabla.columns:
        if normalizar_encabezado(columna) in ('fecha bautismo', 'fecha de bautismo', 'fecha del bautismo'):
            columnas[columna] = 'fecha_bautismo'
    if not {'fecha_bautismo', 'fecha_confirmacion'}.intersection(columnas.values()):
        raise ValueError('Falta la fecha de bautismo o de confirmación.')
    return tabla.rename(columns=columnas).fillna('').to_dict('records')


@router.post('/bautismos', dependencies=[Depends(exigir_presidencia)])
async def registrar_bautismos(periodo: str, file: UploadFile = File(...), db: Session = Depends(get_db)):
    inicio, fin = limites(periodo)
    filas = padron(db, periodo)
    if not filas:
        raise HTTPException(400, 'Primero cargá el padrón de Valientes para este año.')
    candidatos = Counter(identidad(f.unidad, n['nombre']) for f in filas for n in f.integrantes)
    try:
        registros = leer_bautismos(file.filename.lower(), await file.read())
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except Exception:
        raise HTTPException(400, 'No se pudo leer la lista de bautismos.')
    coincidencias = {}
    revisar = []
    hoy = datetime.now(MONTEVIDEO).date()
    for i, registro in enumerate(registros, 1):
        unidad = str(registro['unidad']).strip()
        nombre = str(registro['nombre_preferencia']).strip()
        if not unidad and not nombre:
            continue
        clave = identidad(unidad, nombre)
        if not all(clave) or candidatos[clave] != 1:
            revisar.append(i)
            continue
        fuente = 'bautismo' if registro.get('fecha_bautismo') else 'confirmación'
        valor = registro.get('fecha_bautismo') or registro.get('fecha_confirmacion')
        if not isinstance(valor, datetime) and not re.fullmatch(
            r'\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2} (?:de )?[a-z]+\.? (?:de )?\d{4}',
            ' '.join(str(valor).lower().split())
        ):
            revisar.append(i)
            continue
        try:
            fecha = valor.date() if isinstance(valor, datetime) else leer_fecha(str(valor))
        except (ValueError, OverflowError):
            revisar.append(i)
            continue
        if not inicio <= fecha < fin or fecha > hoy:
            revisar.append(i)
            continue
        coincidencias.setdefault(clave, {}).setdefault((fecha, fuente), []).append(i)
    confirmados = 0
    for (unidad, nombre), eventos in coincidencias.items():
        if len(eventos) != 1:
            for indices in eventos.values():
                revisar.extend(indices)
            continue
        fecha, fuente = next(iter(eventos))
        db.merge(BautismoValiente(anio=str(inicio.year), unidad=unidad, nombre=nombre, fecha=fecha, fuente=fuente))
        confirmados += 1
    if not confirmados:
        raise HTTPException(400, 'Sin coincidencias únicas. Revisá nombre, unidad y fecha del período.')
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'La lista cambió durante la carga. Volvé a intentarlo.')
    return dict(total=confirmados, revisar=revisar)


@router.get('/kpi')
def resumen(periodo: str, db: Session = Depends(get_db)):
    return consultar(db, periodo)


@router.get('/detalle', dependencies=[Depends(exigir_presidencia)])
def detalle(periodo: str, db: Session = Depends(get_db)):
    return consultar(db, periodo, detalle=True)


@router.put('/import', dependencies=[Depends(exigir_presidencia)])
def importar(body: Importacion, periodo: str, db: Session = Depends(get_db)):
    periodo = normalizar(periodo)
    unidades = {}
    for pagina in body.paginas:
        nombre = ' '.join(pagina.unidad.split())
        clave = nombre.casefold()
        fila = unidades.setdefault(clave, RegistroValientes(
            periodo=periodo, clave=clave, unidad=nombre, integrantes=[]
        ))
        for integrante in pagina.integrantes:
            registro = integrante.dict()
            if registro in fila.integrantes:
                raise HTTPException(422, f'Hay una fila repetida en {nombre}. Revisá el registro.')
            fila.integrantes.append(registro)
    try:
        for fila in unidades.values():
            db.merge(fila)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'Cambió la lista durante la carga. Volvé a intentarlo.')
    return dict(total=sum(len(f.integrantes) for f in unidades.values()), unidades=len(unidades))
