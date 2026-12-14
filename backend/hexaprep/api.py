"""API HTTP local (FastAPI). Todo cuelga de create_app para poder probarla con rutas temporales."""
import base64
import os
import secrets
import tempfile
import urllib.parse
from collections import defaultdict
from contextlib import asynccontextmanager
from dataclasses import asdict
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import analytics, auth, backup, events, examen, export, mastery, perfiles, quality, scheduling, selector, tiempo
from .guardados import guardar, listar_guardados, quitar_guardado
from .bank import RUTA_IMAGEN, load_bank, validate_bank
from .db import check_integrity, database_url, get_engine, get_engine_online, upgrade
from .importer import import_bank
from .models import (
    Ajuste, Asignatura, Bloque, Concepto, CopiaSeguridad, Dominio, DominioSnapshot, Evento, Explicacion, Fuente, Opcion,
    Intento, Pregunta, Subtema, Tema, utcnow,
)

ROOT = Path(__file__).resolve().parents[2]


class SessionIn(BaseModel):
    modo: str
    filtro: dict


class AnswerIn(BaseModel):
    sesion_id: str
    pregunta_id: str
    orden_opciones: list[str]
    elegida: str
    confianza: str | None = None
    tiempos: dict = {}
    respuesta: str | None = None  # solo problemas
    respuestas: list[str] | None = None  # solo escritas, una por campo


class ExamenIn(BaseModel):
    fecha: str | None = None


class NotaIn(BaseModel):
    nota: float = Field(ge=0, le=10)


class EventoIn(BaseModel):
    tipo: str
    pregunta_id: str | None = None
    payload: dict = {}


class ReiniciarIn(BaseModel):
    confirmar: bool = False


class GoogleIn(BaseModel):
    credential: str


class CorrectIn(BaseModel):
    sesion_id: str
    pregunta_id: str


class SkipIn(BaseModel):
    pregunta_id: str


class ReportIn(BaseModel):
    motivo: str
    sesion_id: str | None = None


class FocoIn(BaseModel):
    tema_id: str | None = None


class OcultarIn(BaseModel):
    pregunta_id: str
    alcance: str


class GuardarIn(BaseModel):
    pregunta_id: str
    tipo: str


class TextoIn(BaseModel):
    texto: str
    sesion_id: str | None = None


class PathIn(BaseModel):
    ruta: str


class WeakIn(BaseModel):
    n: int = 20


def get_session(request: Request):
    engine = request.app.state.engine
    esquema = getattr(request.state, "esquema", None)
    if esquema and engine.dialect.name == "postgresql":  # cada persona trabaja en su propio esquema
        engine = perfiles.engine_de(engine, esquema)
    with Session(engine) as s:
        yield s


def create_app(db_path: Path | None = None, data_dir: Path | None = None, booklet_dir: Path | None = None,
               static_dir: Path | None = None) -> FastAPI:
    online_url = database_url()  # Postgres en Vercel; el disco allí es de solo lectura salvo /tmp
    data_dir = Path(data_dir or (Path(tempfile.gettempdir()) / "hexaprep" if online_url else ROOT / "data"))
    db_path = Path(db_path or data_dir / "hexaprep.db")
    password = os.environ.get("HEXAPREP_PASSWORD")
    client_id, secreto = os.environ.get("GOOGLE_CLIENT_ID"), os.environ.get("SESSION_SECRET")
    if client_id and not secreto:
        raise RuntimeError("Con GOOGLE_CLIENT_ID hace falta SESSION_SECRET (una cadena larga al azar)")
    booklet_dir = Path(booklet_dir or ROOT / "banks")  # rglob: cada asignatura guarda sus PDF en banks/<asignatura>/fuentes
    static_dir = Path(static_dir or ROOT / "frontend" / "dist")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        data_dir.mkdir(parents=True, exist_ok=True)
        app.state.engine = get_engine_online(online_url) if online_url else get_engine(db_path)
        upgrade(app.state.engine)
        check_integrity(app.state.engine)
        weekly = None if online_url else backup.maybe_weekly_backup(db_path, data_dir / "backups", utcnow())
        if weekly is not None:  # que Ajustes la muestre y se pueda restaurar desde la app
            with Session(app.state.engine) as s:
                backup.record_backup(s, weekly)
        yield
        app.state.engine.dispose()

    app = FastAPI(title="HexaPrep", lifespan=lifespan)

    def permitidos() -> str:
        return os.environ.get("HEXAPREP_EMAILS_PERMITIDOS", "")

    listos: set[str] = set()  # perfiles ya comprobados por esta instancia

    if client_id:  # acceso con Google: los emails de la lista (o cualquiera con `*`), cada uno con su perfil
        @app.middleware("http")
        async def sesion(request: Request, call_next):
            ruta = request.url.path
            if ruta.startswith("/api/") and not ruta.startswith("/api/auth/"):
                datos = auth.leer(secreto, request.cookies.get(auth.COOKIE))
                if not datos or not auth.permitido(datos["e"], permitidos()):
                    return JSONResponse({"detail": "Inicia sesión con Google"}, status_code=401)
                esquema = perfiles.esquema_de(datos["e"])
                if request.app.state.engine.dialect.name == "postgresql" and esquema not in listos:
                    await run_in_threadpool(perfiles.asegurar_perfil, request.app.state.engine, datos["e"])
                    listos.add(esquema)
                request.state.esquema = esquema
            return await call_next(request)

    @app.get("/api/auth/config")
    def auth_config():
        return {"google_client_id": client_id}

    @app.get("/api/auth/me")
    def auth_me(request: Request):
        datos = auth.leer(secreto, request.cookies.get(auth.COOKIE)) if client_id else None
        if not datos or not auth.permitido(datos["e"], permitidos()):
            raise HTTPException(401, "Inicia sesión con Google")
        return {"email": datos["e"]}

    def _abrir_sesion(request: Request, credential: str, response: Response) -> dict:
        """Comprueba el token de Google y la lista de permitidos (o `*`: cualquiera), crea el perfil si falta y pone la cookie de sesión.
        AuthError si el token no vale; PermissionError si el email no está en la lista."""
        c = auth.verificar_google(credential, client_id)
        if not auth.permitido(c["email"], permitidos()):
            raise PermissionError(c["email"])
        engine = request.app.state.engine
        esquema = perfiles.asegurar_perfil(engine, c["email"]) if engine.dialect.name == "postgresql" else "local"
        response.set_cookie(auth.COOKIE, auth.firmar(secreto, c["email"].lower(), esquema, nombre=auth.nombre_de(c)), max_age=auth.DURACION,
                            httponly=True, secure=online_url is not None, samesite="lax", path="/")
        return {"email": c["email"].lower(), "nombre": auth.nombre_de(c)}

    @app.post("/api/auth/google")
    def auth_google(body: GoogleIn, request: Request, response: Response):
        if not client_id:
            raise HTTPException(404, "El acceso con Google no está activado")
        try:
            return _abrir_sesion(request, body.credential, response)
        except auth.AuthError as e:
            raise HTTPException(401, str(e))
        except PermissionError:
            raise HTTPException(403, "Este email no tiene acceso")

    @app.post("/api/auth/google/redirect")
    async def auth_google_redirect(request: Request):
        """Flujo con redirección de Google (app instalada en iPhone, donde la ventana emergente no funciona):
        Google envía un formulario con `credential` y `g_csrf_token` (que debe coincidir con su cookie) y volvemos a la app."""
        if not client_id:
            raise HTTPException(404, "El acceso con Google no está activado")
        form = urllib.parse.parse_qs((await request.body()).decode("utf-8", "ignore"))
        csrf = (form.get("g_csrf_token") or [""])[0]
        if not csrf or not secrets.compare_digest(csrf, request.cookies.get("g_csrf_token", "")):
            return RedirectResponse("/?acceso=error", status_code=303)
        destino = RedirectResponse("/", status_code=303)
        try:
            await run_in_threadpool(_abrir_sesion, request, (form.get("credential") or [""])[0], destino)
        except PermissionError:
            return RedirectResponse("/?acceso=denegado", status_code=303)
        except auth.AuthError:
            return RedirectResponse("/?acceso=error", status_code=303)
        return destino

    def _quien(request: Request) -> dict | None:
        return auth.leer(secreto, request.cookies.get(auth.COOKIE)) if client_id else None

    @app.get("/api/perfil")
    def perfil(request: Request):
        datos = _quien(request)
        return {"email": datos["e"] if datos else None, "nombre": (datos.get("n") or auth.nombre_de_email(datos["e"])) if datos else "",
                "online": online_url is not None, "reiniciar": bool(datos and online_url)}

    @app.post("/api/perfil/reiniciar")
    def perfil_reiniciar(body: ReiniciarIn, request: Request):
        """Empieza de cero (solo online con Google): el progreso anterior se archiva, no se borra."""
        if not body.confirmar:
            raise HTTPException(422, "Falta confirmar el reinicio")
        datos = _quien(request)
        if not (datos and online_url):
            raise HTTPException(501, "Reiniciar solo está disponible online")
        return {"archivado": perfiles.reiniciar(request.app.state.engine, datos["e"], tiempo.ahora())}

    @app.post("/api/auth/logout")
    def auth_logout(response: Response):
        response.delete_cookie(auth.COOKIE, path="/")
        return {"ok": True}

    if password and not client_id:  # acceso por contraseña (HTTP Basic: el navegador la pide solo; el usuario da igual)
        esperada = password.encode()

        @app.middleware("http")
        async def acceso(request: Request, call_next):
            auth, ok = request.headers.get("authorization", ""), False
            if auth.startswith("Basic "):
                try:
                    ok = secrets.compare_digest(base64.b64decode(auth[6:]).partition(b":")[2], esperada)
                except ValueError:
                    ok = False
            if not ok:
                return Response(status_code=401, headers={"WWW-Authenticate": 'Basic realm="HexaPrep"'})
            return await call_next(request)

    # ---------- catálogo y panal ----------
    @app.get("/api/subjects")
    def subjects(s: Session = Depends(get_session)):
        def tipos(a: Asignatura) -> list[str]:  # tipos de pregunta que tiene de verdad (para los botones de practicar)
            return sorted(s.scalars(
                select(Pregunta.tipo).distinct().join(Concepto, Concepto.id == Pregunta.concepto_id)
                .join(Subtema, Subtema.id == Concepto.subtema_id).join(Tema, Tema.id == Subtema.tema_id)
                .join(Bloque, Bloque.id == Tema.bloque_id)
                .where(Bloque.asignatura_id == a.id, Pregunta.es_actual.is_(True), Pregunta.activa.is_(True),
                       Pregunta.excluida.is_(False), Pregunta.deleted_at.is_(None))))

        return [{"id": a.id, "nombre": a.nombre, "idioma": a.idioma, "color": a.color, "acento": a.acento,
                 "percent": mastery.percent_of(s, "asignatura", a.id), "tipos": tipos(a)}
                for a in s.scalars(select(Asignatura).where(Asignatura.deleted_at.is_(None)).order_by(Asignatura.nombre))]

    @app.get("/api/map/{asignatura_id}")
    def map_(asignatura_id: str, s: Session = Depends(get_session)):
        a = s.get(Asignatura, asignatura_id)
        if a is None:
            raise HTTPException(404, "Asignatura desconocida")
        rows = s.execute(
            select(Concepto, Subtema, Tema, Dominio).join(Subtema, Subtema.id == Concepto.subtema_id)
            .join(Tema, Tema.id == Subtema.tema_id).join(Bloque, Bloque.id == Tema.bloque_id)
            .outerjoin(Dominio, Dominio.concepto_id == Concepto.id)
            .where(Bloque.asignatura_id == a.id, Concepto.deleted_at.is_(None))
            .order_by(Bloque.orden, Tema.orden, Tema.nombre, Subtema.orden, Subtema.nombre, Concepto.nombre)).all()
        dias = mastery.dias_acierto(s, [c.id for c, _, _, _ in rows])
        hexes = [{"concepto_id": c.id, "nombre": c.nombre, "subtema_id": sub.id, "subtema": sub.nombre,
                  "tema": t.nombre, "tema_id": t.id, "color": a.acento,
                  "percent": mastery.percent_concepto(d.theta, d.sigma, dias.get(c.id, 0)) if d is not None and d.n_intentos > 0 else 0}
                 for c, sub, t, d in rows]
        subtemas = {h["subtema_id"]: h["subtema"] for h in hexes}
        return {"asignatura": a.nombre, "percent": mastery.percent_of(s, "asignatura", a.id), "hexes": hexes,
                "subtemas": [{"id": i, "nombre": n, "percent": mastery.percent_of(s, "subtema", i)}
                             for i, n in subtemas.items()]}

    @app.get("/api/concepto/{concepto_id}")
    def concepto_(concepto_id: str, s: Session = Depends(get_session)):
        c = s.get(Concepto, concepto_id)
        if c is None or c.deleted_at is not None:
            raise HTTPException(404, "Concepto desconocido")
        sub = s.get(Subtema, c.subtema_id)
        d = s.scalar(select(Dominio).where(Dominio.concepto_id == c.id))
        activo = d is not None and d.n_intentos > 0
        intentos = s.execute(select(Intento.correcta, Intento.trampa_elegida).where(
            Intento.concepto_id == c.id, Intento.deleted_at.is_(None)).order_by(Intento.created_at.desc())).all()
        fallos = defaultdict(int)
        for ok, trampa in intentos:
            if not ok and trampa:
                fallos[trampa] += 1
        return {"concepto_id": c.id, "nombre": c.nombre, "subtema_id": sub.id, "subtema": sub.nombre,
                "percent": mastery.percent_concepto(d.theta, d.sigma, mastery.dias_acierto(s, [c.id]).get(c.id, 0)) if activo else 0,
                "proximo_repaso": d.proximo_repaso.isoformat() if d is not None and d.proximo_repaso else None,
                "recientes": [bool(ok) for ok, _ in intentos[:8]][::-1],
                "trampas": [{"trampa": t, "n": n} for t, n in sorted(fallos.items(), key=lambda x: -x[1])[:3]]}

    # ---------- sesiones ----------
    @app.post("/api/sessions")
    def create_session(body: SessionIn, s: Session = Depends(get_session)):
        filtro = dict(body.filtro)
        asig = filtro.get("asignatura_id")
        if asig and not filtro.get("tema_id") and not filtro.get("subtema_id"):  # D2: solo si Carla marcó un tema en curso
            foco = s.scalar(select(Ajuste.valor).where(Ajuste.clave == f"foco:{asig}"))
            if isinstance(foco, str) and foco:
                filtro["foco_tema_id"] = foco
        try:
            sid = events.start_session(s, body.modo, filtro)
        except ValueError as e:
            raise HTTPException(422, str(e))
        return {"sesion_id": sid}

    @app.get("/api/foco/{asignatura_id}")
    def foco_get(asignatura_id: str, s: Session = Depends(get_session)):
        v = s.scalar(select(Ajuste.valor).where(Ajuste.clave == f"foco:{asignatura_id}"))
        return {"tema_id": v if isinstance(v, str) and v else None}

    @app.put("/api/foco/{asignatura_id}")
    def foco_put(asignatura_id: str, body: FocoIn, s: Session = Depends(get_session)):
        clave = f"foco:{asignatura_id}"
        fila = s.scalar(select(Ajuste).where(Ajuste.clave == clave))
        if body.tema_id is None:
            if fila is not None:
                s.delete(fila)
        else:
            if s.get(Tema, body.tema_id) is None:
                raise HTTPException(404, "Tema desconocido")
            if fila is None:
                s.add(Ajuste(clave=clave, valor=body.tema_id))
            else:
                fila.valor = body.tema_id
        s.commit()
        return {"tema_id": body.tema_id}

    @app.get("/api/sessions/{sesion_id}")
    def session_state(sesion_id: str, s: Session = Depends(get_session)):
        try:
            return asdict(events.resume_session(s, sesion_id))
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")

    @app.get("/api/sessions/{sesion_id}/next")
    def next_(sesion_id: str, s: Session = Depends(get_session)):
        try:
            state = events.resume_session(s, sesion_id)
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")
        q = selector.next_question(s, sesion_id, selector.Filtro(**{
            k: v for k, v in state.filtro.items() if k in selector.Filtro.__dataclass_fields__}))
        if q is None:
            return None
        events.record_event(s, sesion_id, "pregunta_mostrada", q.pregunta_id, {"orden": q.orden, **q.servida},
                            tiempo.ahora())
        return {k: v for k, v in asdict(q).items() if k != "servida"}

    @app.get("/api/sessions/{sesion_id}/resumen")
    def resumen(sesion_id: str, s: Session = Depends(get_session)):
        try:
            return events.session_summary(s, sesion_id)
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")

    @app.post("/api/sessions/{sesion_id}/fin")
    def fin(sesion_id: str, s: Session = Depends(get_session)):
        try:
            return events.finish_session(s, sesion_id)
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")

    @app.post("/api/sessions/{sesion_id}/evento")
    def evento(sesion_id: str, body: EventoIn, s: Session = Depends(get_session)):
        try:
            events.record_client_event(s, sesion_id, body.tipo, body.pregunta_id, body.payload)
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")
        except ValueError as e:
            s.rollback()
            raise HTTPException(422, str(e))
        return {"ok": True}

    @app.post("/api/sessions/{sesion_id}/skip")
    def skip(sesion_id: str, body: SkipIn, s: Session = Depends(get_session)):
        try:
            events.skip_question(s, sesion_id, body.pregunta_id)
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")
        except events.AlreadyAnswered as e:
            raise HTTPException(409, str(e))
        except ValueError as e:
            raise HTTPException(422, str(e))
        return {"ok": True}

    # ---------- respuestas y calidad ----------
    @app.post("/api/answers")
    def answer(body: AnswerIn, s: Session = Depends(get_session)):
        try:
            res = events.submit_answer(s, body.sesion_id, body.pregunta_id, body.orden_opciones, body.elegida,
                                       body.confianza, body.tiempos, body.respuesta, body.respuestas)
        except events.UnknownSession:
            raise HTTPException(404, "Sesión desconocida")
        except events.AlreadyAnswered as e:
            raise HTTPException(409, str(e))
        except ValueError as e:
            raise HTTPException(422, str(e))
        p = s.get(Pregunta, body.pregunta_id)
        mastery.snapshot_daily(s, tiempo.hoy())
        dom = s.scalar(select(Dominio).where(Dominio.concepto_id == p.concepto_id))
        return {
            **asdict(res),
            "explicacion": s.scalar(select(Explicacion.texto).where(Explicacion.pregunta_id == p.id)),
            "trampas": {o.posicion: o.tipo_trampa for o in s.scalars(select(Opcion).where(Opcion.pregunta_id == p.id))
                        if o.tipo_trampa},
            "fuente_id": p.fuente_id, "fuente_pagina": p.fuente_pagina, "fuente_cara": p.fuente_cara,
            "percent": mastery.percent_de(s, dom) if dom and dom.n_intentos else 0,
        }

    @app.post("/api/answers/correct")
    def answer_correct(body: CorrectIn, s: Session = Depends(get_session)):
        try:
            events.mark_correct(s, body.sesion_id, body.pregunta_id)
        except ValueError as e:
            s.rollback()
            raise HTTPException(422, str(e))
        p = s.get(Pregunta, body.pregunta_id)
        mastery.snapshot_daily(s, tiempo.hoy())
        dom = s.scalar(select(Dominio).where(Dominio.concepto_id == p.concepto_id))
        return {"percent": mastery.percent_de(s, dom) if dom and dom.n_intentos else 0}

    @app.get("/api/questions/reported")
    def reported(s: Session = Depends(get_session)):
        return quality.reported_questions(s)

    @app.get("/api/questions/{pregunta_id}")
    def question_detail(pregunta_id: str, s: Session = Depends(get_session)):
        try:
            return quality.question_content(s, pregunta_id)
        except ValueError as e:
            raise HTTPException(404, str(e))

    @app.get("/api/ocultos")
    def ocultos(s: Session = Depends(get_session)):
        return quality.listar_ocultos(s)

    @app.post("/api/ocultos")
    def ocultar(body: OcultarIn, s: Session = Depends(get_session)):
        try:
            return quality.ocultar(s, body.pregunta_id, body.alcance)
        except ValueError as e:
            raise HTTPException(422, str(e))

    @app.delete("/api/ocultos/{registro_id}")
    def mostrar(registro_id: str, s: Session = Depends(get_session)):
        try:
            quality.mostrar_oculto(s, registro_id)
        except ValueError as e:
            raise HTTPException(404, str(e))
        return {"ok": True}

    @app.get("/api/guardados")
    def guardados(asignatura_id: str | None = None, s: Session = Depends(get_session)):
        return listar_guardados(s, asignatura_id)

    @app.post("/api/guardados")
    def guardar_(body: GuardarIn, s: Session = Depends(get_session)):
        try:
            return guardar(s, body.pregunta_id, body.tipo)
        except ValueError as e:
            raise HTTPException(422, str(e))

    @app.delete("/api/guardados/{guardado_id}")
    def quitar_(guardado_id: str, s: Session = Depends(get_session)):
        try:
            quitar_guardado(s, guardado_id)
        except ValueError as e:
            raise HTTPException(404, str(e))
        return {"ok": True}

    @app.post("/api/questions/{pregunta_id}/facil")
    def facil(pregunta_id: str, body: ReportIn, s: Session = Depends(get_session)):
        try:
            quality.anotar_facil(s, pregunta_id, body.sesion_id)
        except ValueError as e:
            raise HTTPException(404, str(e))
        return {"ok": True}

    @app.post("/api/questions/{pregunta_id}/alternativa")
    def alternativa(pregunta_id: str, body: TextoIn, s: Session = Depends(get_session)):
        try:
            quality.anotar_alternativa(s, pregunta_id, body.texto)
        except ValueError as e:
            raise HTTPException(422, str(e))
        return {"ok": True}

    @app.get("/api/alternativas")
    def alternativas(s: Session = Depends(get_session)):
        return quality.listar_alternativas(s)

    @app.post("/api/questions/{pregunta_id}/report")
    def report(pregunta_id: str, body: ReportIn, s: Session = Depends(get_session)):
        try:
            quality.report_question(s, pregunta_id, body.motivo, body.sesion_id)
        except ValueError as e:
            raise HTTPException(404, str(e))
        return {"ok": True}

    @app.put("/api/questions/{pregunta_id}")
    def edit(pregunta_id: str, cambios: dict, s: Session = Depends(get_session)):
        try:
            return {"version": quality.edit_question(s, pregunta_id, cambios)}
        except ValidationError as e:
            s.rollback()
            raise HTTPException(422, "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()))
        except ValueError as e:
            s.rollback()
            raise HTTPException(422, str(e))

    # ---------- fecha de examen (opcional) ----------
    def _examen(s: Session, asignatura_id: str) -> dict:
        a = s.get(Asignatura, asignatura_id)
        if a is None:
            raise HTTPException(404, "Asignatura desconocida")
        ids = mastery._concept_ids(s, "asignatura", asignatura_id)
        tocados = s.scalar(select(func.count()).select_from(Dominio).where(Dominio.concepto_id.in_(ids), Dominio.n_intentos > 0))
        fila = s.scalar(select(Ajuste).where(Ajuste.clave == f"examen:{asignatura_id}"))
        if fila is None or not fila.valor:
            return {"fecha": None, "dias": None, "por_dia": None, "total": len(ids), "tocados": tocados,
                    "sin_tocar": len(ids) - tocados}
        return {"fecha": fila.valor, **examen.plan(date.fromisoformat(fila.valor), tiempo.hoy(), len(ids), tocados)}

    @app.get("/api/examen/{asignatura_id}")
    def examen_get(asignatura_id: str, s: Session = Depends(get_session)):
        return _examen(s, asignatura_id)

    @app.put("/api/examen/{asignatura_id}")
    def examen_put(asignatura_id: str, body: ExamenIn, s: Session = Depends(get_session)):
        if s.get(Asignatura, asignatura_id) is None:
            raise HTTPException(404, "Asignatura desconocida")
        clave = f"examen:{asignatura_id}"
        fila = s.scalar(select(Ajuste).where(Ajuste.clave == clave))
        if body.fecha is None:
            if fila is not None:
                s.delete(fila)
        else:
            try:
                f = date.fromisoformat(body.fecha)
            except ValueError:
                raise HTTPException(422, "La fecha debe ser AAAA-MM-DD")
            hoy = tiempo.hoy()
            if not hoy - timedelta(days=30) <= f <= hoy + timedelta(days=730):
                raise HTTPException(422, "La fecha del examen no tiene sentido")
            if fila is None:
                s.add(Ajuste(clave=clave, valor=body.fecha))
            else:
                fila.valor = body.fecha
        s.flush()
        scheduling.retope_asignatura(s, asignatura_id)  # los repasos ya programados también respetan la fecha nueva
        s.commit()
        return _examen(s, asignatura_id)

    # Nota real del examen: el único dato externo para comprobar si el % de dominio predice el resultado.
    @app.get("/api/examen/{asignatura_id}/nota")
    def nota_get(asignatura_id: str, s: Session = Depends(get_session)):
        fila = s.scalar(select(Ajuste).where(Ajuste.clave == f"nota:{asignatura_id}"))
        return fila.valor if fila is not None else []

    @app.post("/api/examen/{asignatura_id}/nota")
    def nota_post(asignatura_id: str, body: NotaIn, s: Session = Depends(get_session)):
        if s.get(Asignatura, asignatura_id) is None:
            raise HTTPException(404, "Asignatura desconocida")
        clave = f"nota:{asignatura_id}"
        fila = s.scalar(select(Ajuste).where(Ajuste.clave == clave))
        nueva = {"fecha": tiempo.hoy().isoformat(), "nota": body.nota,
                 "dominio": mastery.percent_of(s, "asignatura", asignatura_id)}
        if fila is None:
            s.add(Ajuste(clave=clave, valor=[nueva]))
        else:
            fila.valor = [*fila.valor, nueva]  # asignación nueva: el JSON mutable no se detecta si solo se añade
        s.commit()
        return nota_get(asignatura_id, s)

    # ---------- sugerencias e historial ----------
    @app.get("/api/suggestions")
    def suggestions_(asignatura_id: str | None = None, s: Session = Depends(get_session)):
        return [asdict(x) for x in scheduling.suggestions(s, utcnow(), asignatura_id=asignatura_id)]

    @app.get("/api/history")
    def history(s: Session = Depends(get_session)):
        stamps = s.scalars(select(Evento.t_servidor).where(Evento.tipo == "respuesta_enviada"))
        dias = sorted({tiempo.a_local(t).date().isoformat() for t in stamps})
        by: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
        for snap, sub in s.execute(select(DominioSnapshot, Concepto.subtema_id)
                                   .join(Concepto, Concepto.id == DominioSnapshot.concepto_id)).all():
            by[sub][snap.fecha].append(mastery.progreso(snap.theta, snap.sigma))
        nombres = {i: n for i, n in s.execute(select(Subtema.id, Subtema.nombre))}
        totales = dict(s.execute(select(Concepto.subtema_id, func.count()).where(Concepto.deleted_at.is_(None))
                                 .group_by(Concepto.subtema_id)).all())
        return {"dias": dias, "evolucion": [
            {"subtema_id": sub, "subtema": nombres[sub],
             "puntos": [{"fecha": f, "percent": round(100 * sum(p) / totales[sub])} for f, p in sorted(fechas.items())]}
            for sub, fechas in by.items()]}

    @app.get("/api/analytics")
    def analytics_(asignatura_id: str, dias: int = 0, s: Session = Depends(get_session)):
        if s.get(Asignatura, asignatura_id) is None:
            raise HTTPException(404, "Asignatura desconocida")
        if dias < 0:
            raise HTTPException(422, "dias no puede ser negativo")
        return analytics.analytics(s, asignatura_id, dias)

    # ---------- copias, exportaciones, importación ----------
    @app.post("/api/backup")
    def backup_now(s: Session = Depends(get_session)):
        if online_url:
            raise HTTPException(501, "No disponible online: las copias las hace Neon")
        try:
            path = backup.backup_now(db_path, data_dir / "backups")
        except backup.BackupError as e:
            raise HTTPException(500, str(e))
        return _backup_row(backup.record_backup(s, path))

    @app.get("/api/backup")
    def last_backup(s: Session = Depends(get_session)):
        if online_url:
            raise HTTPException(501, "No disponible online: las copias las hace Neon")
        row = s.scalar(select(CopiaSeguridad).order_by(CopiaSeguridad.id.desc()).limit(1))
        return _backup_row(row) if row else None

    @app.post("/api/restore")
    def restore(body: PathIn, request: Request):
        if online_url:
            raise HTTPException(501, "No disponible online: las copias las hace Neon")
        request.app.state.engine.dispose()
        try:
            backup.restore(Path(body.ruta), db_path)
        except backup.BackupError as e:
            request.app.state.engine = get_engine(db_path)
            raise HTTPException(422, str(e))
        request.app.state.engine = get_engine(db_path)
        upgrade(request.app.state.engine)
        return {"ok": True}

    def _out(name: str) -> Path:
        d = data_dir / "exports"
        d.mkdir(parents=True, exist_ok=True)
        return d / name

    @app.post("/api/export/weak")
    def export_weak(body: WeakIn, s: Session = Depends(get_session)):
        export.export_weak(s, body.n, p := _out("weak.json"))
        return {"ruta": str(p)}

    @app.post("/api/export/events")
    def export_events(s: Session = Depends(get_session)):
        export.export_events_csv(s, p := _out("eventos.csv"))
        return {"ruta": str(p)}

    @app.post("/api/export/bank/{asignatura_id}")
    def export_bank(asignatura_id: str, s: Session = Depends(get_session)):
        if s.get(Asignatura, asignatura_id) is None:
            raise HTTPException(404, "Asignatura desconocida")
        quality.export_bank(s, asignatura_id, p := _out(f"banco-{asignatura_id[:8]}.json"))
        return {"ruta": str(p)}

    @app.post("/api/import")
    def import_(body: PathIn, s: Session = Depends(get_session)):
        if online_url:
            raise HTTPException(501, "No disponible online: los bancos se cargan con tools/import_bank.py")
        path = Path(body.ruta)
        if path.suffix != ".json" or not path.is_file():
            raise HTTPException(404, f"No encuentro el banco {path.name}")
        errors = validate_bank(path)
        if errors:
            raise HTTPException(422, "; ".join(errors[:5]))
        return asdict(import_bank(s, load_bank(path), archivo=path.name))

    # ---------- imágenes de las preguntas ----------
    @app.get("/api/imagen/{ruta:path}")
    def imagen(ruta: str):
        if not RUTA_IMAGEN.fullmatch(ruta):  # solo rutas relativas simples: nada de «..», comodines ni absolutas
            raise HTTPException(404, "Imagen no encontrada")
        carpetas = sorted(booklet_dir.iterdir()) if booklet_dir.is_dir() else []
        found = next((f for d in carpetas if (f := d / "img" / ruta).is_file()), None)
        if found is None:
            raise HTTPException(404, "Imagen no encontrada")
        return FileResponse(found, headers={"Cache-Control": "public, max-age=86400"})

    # ---------- booklets ----------
    @app.get("/api/booklet/{fuente_id}")
    def booklet(fuente_id: str, s: Session = Depends(get_session)):
        f = s.get(Fuente, fuente_id)
        if f is None or not f.archivo:
            raise HTTPException(404, "Esta pregunta no tiene booklet asociado")
        found = next(booklet_dir.rglob(f.archivo), None) if booklet_dir.is_dir() else None
        if found is None:
            raise HTTPException(404, f"No encuentro el PDF {f.archivo} en {booklet_dir}. Copia el booklet en esa carpeta.")
        return FileResponse(found, media_type="application/pdf", content_disposition_type="inline")

    # El frontend compilado va al final: las rutas /api tienen prioridad.
    if static_dir.is_dir():
        app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")

    return app


def _backup_row(row: CopiaSeguridad) -> dict:
    return {"ruta": row.ruta, "verificada": row.verificada, "n_eventos": row.n_eventos,
            "fecha": row.created_at.isoformat()}
