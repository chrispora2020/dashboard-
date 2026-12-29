import unittest
from datetime import datetime

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db import Base
from app.historial_recomendaciones import historial, registrar_corte
from app.models import JovenRecomendacion


class HistorialRecomendacionesTest(unittest.TestCase):
    def test_conserva_ultima_carga_de_cada_anio_por_unidad(self):
        engine = create_engine('sqlite:///:memory:')
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            for fecha, estado in [
                (datetime(2025, 10, 5), 'cancelada'),
                (datetime(2025, 12, 20), 'vence_pronto'),
                (datetime(2026, 12, 20), 'vencida'),
            ]:
                registrar_corte(db, 'jovenes')
                db.query(JovenRecomendacion).delete()
                db.add(JovenRecomendacion(nombre='Ejemplo', unidad='Norte',
                                          estado_normalizado=estado, created_at=fecha))
                registrar_corte(db, 'jovenes')
                db.commit()

        with Session(engine) as db:
            cortes = historial(db)['jovenes']
            self.assertEqual(cortes[2025]['fecha'].month, 12)
            self.assertEqual(cortes[2025]['unidades']['Norte'], {'real': 1, 'potencial': 1})
            self.assertEqual(cortes[2026]['unidades']['Norte'], {'real': 0, 'potencial': 1})
            self.assertNotIn(2024, cortes)
