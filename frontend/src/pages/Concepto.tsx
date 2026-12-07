import { useEffect, useState } from "react";
import { api, type ConceptoInfo } from "../api";
import { ErrorCarga } from "../components/ErrorCarga";
import { t } from "../i18n";
import { Subtopic } from "./Subtopic";
import "./subtema.css";

type Client = Pick<typeof api, "getConcepto" | "createSession" | "nextQuestion" | "answer" | "reportQuestion" | "getMap"> & Partial<Pick<typeof api, "getSession">>;

/** «hoy», «mañana» o «en N días» a partir de la fecha del próximo repaso. */
export function cuando(iso: string, ahora = Date.now()): string {
  const dias = Math.floor((new Date(iso.endsWith("Z") ? iso : `${iso}Z`).getTime() - ahora) / 86_400_000);
  return dias < 1 ? t("concepto.hoy") : dias === 1 ? t("concepto.manana") : `${t("concepto.enDias").replace("{n}", String(dias))}`;
}

/** Ficha de un concepto: dominio, próximo repaso, lo que más falla, últimas respuestas y práctica solo de ese concepto. */
export function Concepto({ asignaturaId, conceptoId, client = api, onBack, color }: {
  asignaturaId: string; conceptoId: string; client?: Client; onBack: () => void; color?: string;
}) {
  const [c, setC] = useState<ConceptoInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [practicando, setPracticando] = useState(false);
  useEffect(() => {
    let alive = true;
    if (practicando) return;
    client.getConcepto(conceptoId).then((x) => alive && setC(x)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [conceptoId, client, practicando]);

  if (failed) return <ErrorCarga />;
  if (!c) return <p role="status" className="sr-only">{t("app.cargando")}</p>;
  if (practicando) return <Subtopic asignaturaId={asignaturaId} subtemaId={c.subtema_id} conceptoId={c.concepto_id} client={client} onBack={() => setPracticando(false)} />;
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6" style={{ "--c": color ?? "var(--lila)" } as React.CSSProperties}>
      <button type="button" onClick={onBack} className="min-h-11 px-1 text-[15px] font-medium text-[var(--ink-2)]">{c.subtema}</button>
      <div className="mt-2 flex flex-col gap-1">
        <span className="st-kicker">{t("concepto.kicker")}</span>
        <h1 className="text-2xl leading-tight font-medium">{c.nombre}</h1>
        <span className="text-[13px] text-[var(--ink-2)]">
          {Math.round(c.percent)} % {t("concepto.dominado")}{c.proximo_repaso ? ` · ${t("concepto.proximoRepaso")} ${cuando(c.proximo_repaso)}` : ""}
        </span>
      </div>
      {c.trampas.length > 0 && (
        <div className="mt-6">
          <span className="co-etq">{t("concepto.masFallas")}</span>
          <div className="co-trampas">{c.trampas.map((x) => <span key={x.trampa}>{x.trampa}</span>)}</div>
        </div>
      )}
      {c.recientes.length > 0 && (
        <div className="mt-6">
          <span className="co-etq">{c.recientes.length === 1 ? t("concepto.ultima") : t("concepto.ultimas").replace("{n}", String(c.recientes.length))}</span>
          <ul className="co-recientes" aria-label={t("concepto.ultimasAria")}>
            {c.recientes.map((ok, i) => <li key={i} data-ok={ok} aria-label={ok ? t("concepto.acierto") : t("concepto.fallo")}>{ok ? "✓" : "✗"}</li>)}
          </ul>
        </div>
      )}
      <div className="st-practicar">
        <button type="button" onClick={() => setPracticando(true)} className="rounded-[11px] bg-[var(--ink)] px-5 py-2 font-medium text-[var(--on-ink)] shadow-[3px_3px_0_var(--lila)] btn-duro">
          {t("concepto.practicar")}
        </button>
      </div>
    </section>
  );
}
