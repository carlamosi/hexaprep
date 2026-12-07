import { useEffect, useState } from "react";
import type { Hex } from "../api";
import { t } from "../i18n";
import { group } from "./HexMap";
import { sinPrefijoTema } from "../rotulo";

/** Botón del banner que abre el índice de temas y subtemas; al elegir uno, baja hasta su tira y le da el foco. */
export function IndicePanal({ hexes }: { hexes: Hex[] }) {
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [abierto]);
  const ir = (id: string) => {
    setAbierto(false);
    const fila = document.getElementById(`sub-${id}`);
    fila?.scrollIntoView({ block: "center" });
    fila?.focus();
  };
  return (
    <>
      <button type="button" className="banner-indice" aria-label={t("panal.indice")} onClick={() => setAbierto(true)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h3M10 7h10M4 12h3M10 12h10M4 17h3M10 17h10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </button>
      {abierto && (
        <div className="indice-fondo" onClick={() => setAbierto(false)}>
          <div className="indice" role="dialog" aria-modal="true" aria-label={t("panal.indice")} onClick={(e) => e.stopPropagation()}>
            {group(hexes).map((tema) => (
              <section key={tema.id}>
                <h2>{sinPrefijoTema(tema.nombre)}</h2>
                {tema.subtemas.map((s) => <button key={s.id} type="button" onClick={() => ir(s.id)}>{s.nombre}</button>)}
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
