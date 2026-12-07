import { useEffect, useRef, useState } from "react";
import { api, type MapResponse } from "../api";
import { Practice } from "../components/Practice";
import { t } from "../i18n";
import { clearSession, openSession, savedSession } from "../session";
import { Review, type Fallo } from "./Review";
import { ErrorCarga } from "../components/ErrorCarga";
import { tramo } from "../components/HexMap";
import "./subtema.css";

type Client = Pick<typeof api, "createSession" | "nextQuestion" | "answer" | "reportQuestion" | "getMap"> & Partial<Pick<typeof api, "getSession">>;

interface Props {
  asignaturaId: string;
  subtemaId: string;
  client?: Client;
  onBack: () => void;
  /** Abre la ficha de un concepto (las filas son botones solo si se pasa). */
  onConcepto?: (conceptoId: string) => void;
  /** Práctica de un solo concepto: empieza sola y, al acabar, vuelve con `onBack`. */
  conceptoId?: string;
}

/** Subtema: su dominio, sus conceptos y práctica sin límite de tanda. */
export function Subtopic({ asignaturaId, subtemaId, client = api, onBack, onConcepto, conceptoId }: Props) {
  const [map, setMap] = useState<MapResponse | null>(null);
  const [sid, setSid] = useState<string | null>(null);
  const [answered, setAnswered] = useState(0);
  const [fin, setFin] = useState(false);
  const [failed, setFailed] = useState(false);
  const fallos = useRef<Fallo[]>([]);
  const key = conceptoId ? `hexaprep.sesion.concepto.${conceptoId}` : `hexaprep.sesion.subtema.${subtemaId}`;

  useEffect(() => {
    let alive = true;
    client.getMap(asignaturaId).then((m) => alive && setMap(m)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [asignaturaId, client]);

  async function start() {
    if (!savedSession(key)) fallos.current = [];
    try {
      const o = await openSession(key, client, () =>
        client.createSession("repaso_subtema", { asignatura_id: asignaturaId, subtema_id: subtemaId, ...(conceptoId ? { concepto_id: conceptoId } : {}) }));
      setSid(o.sid);
      setAnswered(o.answered);
    } catch {
      setFailed(true);
    }
  }

  const empezado = useRef(false);
  useEffect(() => { if (conceptoId && map && !empezado.current) { empezado.current = true; void start(); } }, [conceptoId, map]); // eslint-disable-line react-hooks/exhaustive-deps

  function done() {
    clearSession(key);
    setFin(true);
    client.getMap(asignaturaId).then(setMap).catch(() => undefined);
  }

  if (failed) return <ErrorCarga />;
  if (!map) return <p role="status" className="sr-only">{t("app.cargando")}</p>;

  const conceptos = map.hexes.filter((h) => h.subtema_id === subtemaId);
  const nombre = conceptos[0]?.subtema ?? "";
  const percent = map.subtemas.find((s) => s.id === subtemaId)?.percent ?? 0;

  if (sid && !fin) {
    return (
      <section className="px-4 py-6">
        <Practice
          sesionId={sid}
          client={client}
          initialAnswered={answered}
          onDone={done}
          onTerminar={done}
          onAnswered={(q, r) => {
            if (!r.correcta) {
              fallos.current.push({
                pregunta_id: q.pregunta_id, enunciado: q.enunciado, trampa: r.trampa,
                fuente_id: r.fuente_id, fuente_pagina: r.fuente_pagina, fuente_cara: r.fuente_cara,
              });
            }
          }}
        />
      </section>
    );
  }
  if (fin) {
    return (
      <>
        <Review fallos={fallos.current} />
        <div className="mx-auto flex max-w-3xl gap-3 px-4 pb-8">
          <button type="button" onClick={() => { if (conceptoId) onBack(); else { setFin(false); setSid(null); } }} className="rounded-[11px] border border-[var(--rule-2)] px-4 py-2 text-[var(--lila-ink)]">
            {nombre}
          </button>
          <button type="button" onClick={onBack} className="rounded-[11px] bg-[var(--ink)] px-5 py-2 font-medium text-[var(--on-ink)] shadow-[3px_3px_0_var(--lila)] btn-duro">
            {t("subtema.volver")}
          </button>
        </div>
      </>
    );
  }
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6" style={{ "--c": conceptos[0]?.color } as React.CSSProperties}>
      <button type="button" onClick={onBack} className="min-h-11 px-1 text-[15px] font-medium text-[var(--ink-2)]">{t("subtema.volver")}</button>
      <div className="st-cab">
        <span data-testid="subtema-hex" className="st-hex">{Math.round(percent)} %</span>
        <div className="flex flex-col gap-1">
          <span className="st-kicker">{t("subtema.kicker")}</span>
          <h1 className="text-2xl leading-tight font-medium">{nombre}</h1>
          <span className="text-[13px] text-[var(--ink-2)]">{conceptos.length} {t("subtema.nConceptos")} · {conceptos.filter((c) => tramo(c.percent) === 3).length} {t("subtema.dominados")}</span>
        </div>
      </div>
      <ul className="st-lista">
        {conceptos.map((c) => (
          <li key={c.concepto_id}>
            <button type="button" className="st-fila" disabled={!onConcepto} onClick={() => onConcepto?.(c.concepto_id)}>
              <i data-tramo={tramo(c.percent)}>{Math.round(c.percent)}</i>
              <span><strong className="text-[15px] font-medium">{c.nombre}</strong><small>{t(`subtema.estado.${tramo(c.percent)}`)}</small></span>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" className="st-flecha"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </li>
        ))}
      </ul>
      <div className="st-practicar">
        <button type="button" onClick={() => void start()} className="rounded-[11px] bg-[var(--ink)] px-5 py-2 font-medium text-[var(--on-ink)] shadow-[3px_3px_0_var(--lila)] btn-duro">
          {t("subtema.practicar")}
        </button>
      </div>
    </section>
  );
}
