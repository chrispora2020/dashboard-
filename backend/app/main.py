import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from . import init_db
from .routes_valientes import router as valientes_router
from .routes_metas import router as metas_router
from .routes_auth import router as auth_router
from .routes_files import router as files_router
from .routes_internal import router as internal_router
from .routes_conversos import router as conversos_router
from .routes_kpis import router as kpis_router
from .routes_jovenes import router as jovenes_router
from .routes_adultos import router as adultos_router
from .routes_misioneros import router as misioneros_router
from .routes_asistencia import router as asistencia_router
from .routes_lcr import router as lcr_router
from .routes_ministering import router as ministering_router
from .routes_stake_messages import router as stake_messages_router
from .routes_council_assignments import router as council_assignments_router
from .routes_meeting_ai import router as meeting_ai_router

app = FastAPI(title="KPI PDF Extractor API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    init_db.init()

    diagnostics = None
    try:
        from .db import db_runtime_diagnostics

        diagnostics = db_runtime_diagnostics()
    except Exception:
        diagnostics = None

    if diagnostics:
        logging.info("[DB] Using %s", diagnostics["database_url_masked"])
        if diagnostics.get("is_ephemeral_sqlite"):
            logging.warning(
                "[DB] SQLite en ruta no persistente (%s). Los datos pueden perderse al reiniciar/desplegar.",
                diagnostics.get("sqlite_path"),
            )


app.include_router(auth_router, prefix="/api/auth")
app.include_router(metas_router, prefix="/api")
app.include_router(files_router, prefix="/api/files")
app.include_router(internal_router, prefix="/api/internal")
app.include_router(conversos_router, prefix="/api")
app.include_router(valientes_router, prefix="/api")
app.include_router(kpis_router, prefix="/api")
app.include_router(jovenes_router, prefix="/api")
app.include_router(adultos_router, prefix="/api")
app.include_router(misioneros_router, prefix="/api")
app.include_router(asistencia_router, prefix="/api")
app.include_router(lcr_router, prefix="/api")
app.include_router(ministering_router, prefix="/api")
app.include_router(stake_messages_router, prefix="/api")
app.include_router(council_assignments_router, prefix="/api")
app.include_router(meeting_ai_router, prefix="/api")


@app.get("/")
def root():
    return {"status": "ok", "message": "Dashboard API running", "docs": "/docs"}


@app.get("/health")
def health():
    return {"status": "healthy"}
