"""Simulador: ¿con qué selector llega una alumna al examen con más temario recordado?

Corre el selector y el registro de respuestas reales de la app (base SQLite temporal con los bancos de una asignatura)
contra una alumna virtual, moviendo el reloj de la app día a día. Solo mide; no toca datos reales.

Uso: python tools/simular.py catala --dias 30 --semillas 5 [--politica actual|plan]

Supuestos de la alumna virtual (sacados del historial real, ver docs/diseno/PLANIFICADOR.md):
- Practica el 55 % de los días; ese día hace 1 a 3 sesiones; cada sesión, una cantidad de preguntas lognormal con mediana
  13 (p25 ~6, p75 ~28): como las sesiones reales de 1,3, 3,5 y 8 minutos a unos 16 s por pregunta.
- Memoria verdadera por concepto (independiente del modelo de la app): estabilidad S en días y recuerdo R = 0,9^(t/S)
  (la misma familia de curvas que FSRS). Un concepto nuevo, tras ver la respuesta, queda con S = 0,4 a 1,2 días según
  lo difícil que sea. Recordar con éxito multiplica S por 1 + 2,5 (1 - R) + 0,4: más ganancia cuanto más costó (espaciado
  y dificultad deseable); dentro de la misma sesión casi no suma (práctica masiva). Fallar deja S al 40 % pero la
  corrección (ver la respuesta, reescribir) lo vuelve a fijar como si fuera nuevo.
- P(acierto) = azar del tipo + (1 - azar) R · ajuste por dificultad de la pregunta. Lo no visto: solo azar más un 10 %.
- Nota del examen: R medio de TODOS los conceptos el día del examen (lo no visto cuenta solo el azar). Es lo que importa.
"""
import argparse
import json
import math
import random
import statistics as st
import sys
import tempfile
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "tools"))

from sqlalchemy import select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from hexaprep import events, models, selector, tiempo  # noqa: E402
from hexaprep.bank import load_bank  # noqa: E402
from hexaprep.db import get_engine, upgrade  # noqa: E402
from hexaprep.importer import import_bank  # noqa: E402
from hexaprep.models import Ajuste, Asignatura, Bloque, Concepto, Opcion, Pregunta, Subtema, Tema  # noqa: E402

AZAR = {"test": 0.25, "vf": 0.5}
INICIO = datetime(2027, 1, 11, 17, 0)


class Reloj:
    t = INICIO


class _DT(datetime):
    @classmethod
    def now(cls, tz=None):
        return Reloj.t if tz is None else Reloj.t.replace(tzinfo=tz)


def mover_reloj() -> None:
    models.datetime = _DT  # utcnow() de la app lee este nombre al llamarse
    tiempo.datetime = _DT


class Alumna:
    def __init__(self, rng: random.Random, conceptos: list[str]):
        self.rng = rng
        self.dif = {c: rng.uniform(0.0, 1.0) for c in conceptos}  # 0 fácil, 1 difícil
        self.S: dict[str, float] = {}
        self.ultimo: dict[str, datetime] = {}
        self.sesion_vista: dict[str, str] = {}

    def R(self, c: str, t: datetime) -> float:
        if c not in self.S:
            return 0.0
        return 0.9 ** (max((t - self.ultimo[c]).total_seconds() / 86400, 0) / self.S[c])

    def responde(self, c: str, tipo: str, dificultad: int, sid: str) -> bool:
        g = AZAR.get(tipo, 0.0)
        r = self.R(c, Reloj.t)
        base = r if c in self.S else 0.1
        p = g + (1 - g) * base * (1.15 - 0.1 * dificultad)
        ok = self.rng.random() < min(max(p, 0.0), 1.0)
        misma = self.sesion_vista.get(c) == sid
        if c not in self.S:
            self.S[c] = 0.4 + 0.8 * (1 - self.dif[c])
        elif ok and not misma:
            self.S[c] *= 1 + 2.5 * (1 - r) + 0.4
        elif not ok:
            self.S[c] = max(self.S[c] * 0.4, 0.4 + 0.8 * (1 - self.dif[c]))
        self.ultimo[c] = Reloj.t
        self.sesion_vista[c] = sid
        return ok


def preparar(asignatura: str, tmp: Path):
    eng = get_engine(tmp / "sim.db")
    upgrade(eng)
    from import_bank import descubrir_bancos
    with Session(eng) as s:
        for f in descubrir_bancos():
            if f.parent.name == asignatura:
                try:
                    import_bank(s, load_bank(f), archivo=f.name)
                except Exception:
                    pass
    return eng


def contestar(s: Session, sid: str, q, ok: bool) -> None:
    if q.tipo in ("test", "vf"):
        correcta = s.scalar(select(Opcion.posicion).where(Opcion.pregunta_id == q.pregunta_id, Opcion.correcta.is_(True)))
        letras = ["a", "b"] if q.tipo == "vf" else ["a", "b", "c", "d"]
        elegida = correcta if ok else next(l for l in letras if l != correcta)
        events.submit_answer(s, sid, q.pregunta_id, letras, elegida, None, {"t_envio": 16})
        return
    if q.tipo == "escrita":
        events.submit_answer(s, sid, q.pregunta_id, [], "a", None, {"t_envio": 16}, respuestas=["∅"] * max(len(q.campos), 1))
    else:
        events.submit_answer(s, sid, q.pregunta_id, [], "a", None, {"t_envio": 16}, respuesta="987654321")
    if ok:
        events.mark_correct(s, sid, q.pregunta_id)


def simular(asignatura: str, dias: int, semilla: int, politica: str) -> dict:
    rng = random.Random(1000 + semilla)  # alumna y selector
    cal = random.Random(semilla)  # calendario de días y sesiones: igual para las dos políticas
    selector.NUEVO_CUBRE = 0.4 if politica == "plan" else 0.0  # «actual» = sin equilibrio de temas
    Reloj.t = INICIO
    with tempfile.TemporaryDirectory() as d:
        eng = preparar(asignatura, Path(d))
        with Session(eng) as s:
            asig = s.scalar(select(Asignatura.id))
            tema_de = dict(s.execute(select(Concepto.id, Tema.nombre).join(Subtema, Subtema.id == Concepto.subtema_id)
                                     .join(Tema, Tema.id == Subtema.tema_id)).all())
            examen = (INICIO + timedelta(days=dias)).date()
            s.add(Ajuste(clave=f"examen:{asig}", valor=examen.isoformat()))
            s.commit()
            al = Alumna(random.Random(semilla), list(tema_de))
            n_resp = 0
            for dia in range(dias):
                if cal.random() > 0.55:
                    continue
                for k in range(cal.choice([1, 1, 2, 2, 3])):
                    Reloj.t = INICIO + timedelta(days=dia, hours=2 * k, minutes=cal.randint(0, 50))
                    sid = events.start_session(s, "practica", {})
                    n = min(max(1, round(cal.lognormvariate(math.log(13), 0.9))), 120)
                    for _ in range(n):
                        q = selector.next_question(s, sid, selector.Filtro(asignatura_id=asig, objetivo=0.7), rng=rng)
                        if q is None:
                            break
                        try:
                            contestar(s, sid, q, al.responde(q.concepto_id, q.tipo, q.dificultad, sid))
                        except events.AlreadyAnswered:
                            break
                        n_resp += 1
                        Reloj.t += timedelta(seconds=16)
                    events.finish_session(s, sid)
            fin = datetime.combine(examen, datetime.min.time()) + timedelta(hours=9)
            Rs = {c: al.R(c, fin) for c in tema_de}
            por_tema = defaultdict(list)
            for c, t in tema_de.items():
                por_tema[t].append(c in al.S)
        eng.dispose()
    return {"respuestas": n_resp, "nota": 100 * st.mean(Rs.values()), "cubierto": 100 * len(al.S) / len(Rs),
            "recordado_80": 100 * sum(r >= 0.8 for r in Rs.values()) / len(Rs),
            "tema_menos_cubierto": 100 * min(st.mean(v) for v in por_tema.values())}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("asignatura")
    ap.add_argument("--dias", type=int, default=30)
    ap.add_argument("--semillas", type=int, default=5)
    ap.add_argument("--politica", default="actual", choices=["actual", "plan"], help="actual: sin equilibrio de temas; plan: con él")
    a = ap.parse_args()
    mover_reloj()
    filas = [simular(a.asignatura, a.dias, sem, a.politica) for sem in range(a.semillas)]
    print(f"{a.asignatura} · {a.dias} días · política {a.politica} · {a.semillas} alumnas")
    for k in filas[0]:
        v = [f[k] for f in filas]
        print(f"  {k:20} media {st.mean(v):6.1f}   min {min(v):6.1f}   max {max(v):6.1f}")
    print(json.dumps(filas))


if __name__ == "__main__":
    main()
