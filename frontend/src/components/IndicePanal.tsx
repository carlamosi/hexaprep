import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Hex } from "../api";
import { t, tn } from "../i18n";
import { group } from "./HexMap";
import { sinPrefijoTema } from "../rotulo";

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

/** Botón del banner que abre el índice en árbol (temas plegables con sus subtemas); al elegir un subtema, baja hasta su tira y le da el foco. */
export function IndicePanal({ hexes, subtemas }: { hexes: Hex[]; subtemas?: { id: string; percent: number }[] }) {
  const [abierto, setAbierto] = useState(false);
  const [desplegados, setDesplegados] = useState<string[]>([]);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!abierto) return;
    cerrar.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (setAbierto(false), boton.current?.focus());
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [abierto]);
  const cerrarIndice = () => { setAbierto(false); boton.current?.focus(); };
  const ir = (id: string) => {
    setAbierto(false);
    const fila = document.getElementById(`sub-${id}`);
    fila?.scrollIntoView({ block: "center" });
    fila?.focus();
  };
  const temas = group(hexes);
  const subPct = (s: { id: string; hexes: Hex[] }) => Math.round(subtemas?.find((x) => x.id === s.id)?.percent ?? mean(s.hexes.map((h) => h.percent)));
  const alternar = (id: string) => setDesplegados((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));
  return (
    <>
      <button ref={boton} type="button" className="banner-indice" aria-label={t("panal.indice")} onClick={() => setAbierto(true)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h3M10 7h10M4 12h3M10 12h10M4 17h3M10 17h10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      {abierto && createPortal(
        <div className="indice-fondo" onClick={cerrarIndice}>
          <div className="indice" role="dialog" aria-modal="true" aria-label={t("panal.indice")} onClick={(e) => e.stopPropagation()}>
            <button ref={cerrar} type="button" className="indice-cerrar" onClick={cerrarIndice}>{t("panal.cerrar")}</button>
            <h1>{t("panal.indiceTitulo")}</h1>
            <p className="indice-resumen">{tn("panal.temas", temas.length)} · {tn("panal.subtemas", temas.reduce((n, x) => n + x.subtemas.length, 0))} · {tn("panal.conceptos", hexes.length)}</p>
            {temas.map((tema) => {
              const abierto = desplegados.includes(tema.id);
              return (
                <div key={tema.id} className="indice-tema">
                  <button type="button" className="indice-tema-fila" aria-expanded={abierto} aria-controls={`indice-${tema.id}`} onClick={() => alternar(tema.id)}>
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="indice-chev"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <span className="indice-nombre">{sinPrefijoTema(tema.nombre)}</span>
                    <span className="indice-pct">{mean(tema.subtemas.map(subPct))} %</span>
                  </button>
                  {abierto && (
                    <div id={`indice-${tema.id}`} className="indice-subs">
                      {tema.subtemas.map((s) => (
                        <button key={s.id} type="button" className="indice-sub" onClick={() => ir(s.id)}>
                          <span>{s.nombre}</span><span className="indice-pct-sub">{subPct(s)} %</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
