import { useEffect, useRef, useState } from "react";
import type { AnswerResult } from "../api";
import { t } from "../i18n";

// shortcut: una «clasificar» es una escrita cuyo enunciado es «Classifica cada paraula: A, B o C.»; si hace falta otro texto, pasar a un campo `columnas` en el banco.
const PATRON = /^Classifica cada paraula(?: escrivint)?: (.+)\.$/;

/** Columnas de una pregunta de clasificar, o null si el enunciado no es de ese tipo. */
export function columnasDe(enunciado: string): string[] | null {
  const m = PATRON.exec(enunciado);
  return m ? m[1].split(/,\s*|\s+o\s+/).filter(Boolean) : null;
}

interface Props {
  palabras: string[];
  columnas: string[];
  disabled: boolean;
  resultado: AnswerResult["campos"] | undefined;
  onSubmit: (valores: string[], stats: Record<string, number>) => void;
  onCopiaLista?: (lista: boolean) => void;
  /** Solo pruebas: colocación inicial. */
  initial?: (string | null)[];
}

/** Tocar una palabra y luego su columna (móvil y teclado), o arrastrarla (escritorio). */
export function Clasificar({ palabras, columnas, disabled, resultado, onSubmit, onCopiaLista, initial }: Props) {
  const [lugar, setLugar] = useState<(string | null)[]>(() => initial ?? palabras.map(() => null));
  const [sel, setSel] = useState<number | null>(null);
  const [t0] = useState(() => performance.now());
  useEffect(() => { onCopiaLista?.(true); }, [onCopiaLista]);
  const bloqueado = disabled || resultado != null;
  const [fantasma, setFantasma] = useState<{ i: number; x: number; y: number } | null>(null);
  const movido = useRef(false);

  // Arrastre con el puntero (ratón, lápiz y dedo): no depende del drag nativo de HTML, que falla en botones y en móvil.
  function empezar(e: React.PointerEvent, i: number) {
    if (bloqueado || e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY;
    movido.current = false;
    const mover = (m: PointerEvent) => {
      if (!movido.current && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
      movido.current = true;
      setFantasma({ i, x: m.clientX, y: m.clientY });
    };
    const soltar = (u: PointerEvent) => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      setFantasma(null);
      if (!movido.current || u.type === "pointercancel") return;
      const zona = document.elementFromPoint(u.clientX, u.clientY)?.closest<HTMLElement>("[data-col]");
      if (zona) colocar(i, zona.dataset.col || null);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  }

  function colocar(i: number, col: string | null) {
    setLugar((l) => l.map((x, j) => (j === i ? col : x)));
    setSel(null);
  }
  function fichas(col: string | null) {
    return palabras.map((p, i) => ({ p, i })).filter(({ i }) => lugar[i] === col).map(({ p, i }) => {
      const r = resultado?.[i];
      const estado = r ? (r.correcto ? "border-[var(--ok)] bg-[var(--ok-soft)]" : "border-[var(--ko)] bg-[var(--ko-soft)]")
        : sel === i ? "border-[var(--lila)] bg-[var(--lila-soft,transparent)] ring-2 ring-[var(--lila)]" : "border-[var(--rule-2)] bg-[var(--paper,transparent)]";
      return (
        <div key={i} className="flex flex-col items-start gap-1">
          <button
            type="button" disabled={bloqueado} aria-pressed={sel === i}
            onPointerDown={(e) => empezar(e, i)}
            onClick={() => { if (movido.current) { movido.current = false; return; } setSel(sel === i ? null : i); }}
            className={`min-h-11 cursor-grab touch-none select-none rounded-[11px] border px-4 text-lg transition-colors duration-150 active:cursor-grabbing ${fantasma?.i === i ? "opacity-40" : ""} ${estado}`}
          >{p}</button>
          {r && !r.correcto && <p data-fallo className="text-sm text-[var(--ko)]">{p} → {r.esperado[0]}. {t("practica.loPusisteEn")} {col}</p>}
        </div>
      );
    });
  }

  return (
    <div className="mt-5 space-y-4">
      <p className="text-sm text-[var(--ink-3)]">{t("practica.clasificaAyuda")}</p>
      <div data-col="" className="flex min-h-11 flex-wrap gap-2" aria-label={t("practica.sinColocar")}>{fichas(null)}</div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {columnas.map((col, n) => (
          <section
            key={col} data-col={col}
            className="flex min-h-32 flex-col gap-2 rounded-[11px] border border-dashed border-[var(--rule-2)] p-2"
          >
            <button
              type="button" disabled={bloqueado || sel === null} aria-label={`${t("practica.columna")} ${col}`}
              onClick={() => sel !== null && colocar(sel, col)}
              className="min-h-11 rounded-[8px] text-base font-semibold text-[var(--ink)] transition-colors duration-150 enabled:bg-[var(--lila-soft,transparent)] enabled:ring-1 enabled:ring-[var(--lila)]"
            ><span aria-hidden="true" className="mr-2 inline-flex h-[26px] w-[23px] items-center justify-center bg-[var(--lila-soft)] text-xs text-[var(--lila-ink)] [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]">{n + 1}</span>{col}</button>
            <div className="flex flex-wrap gap-2">{fichas(col)}</div>
          </section>
        ))}
      </div>
      {fantasma && (
        <div aria-hidden="true" style={{ left: fantasma.x, top: fantasma.y }} className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-[11px] border border-[var(--lila)] bg-[var(--card)] px-4 py-2 text-lg shadow-lg">{palabras[fantasma.i]}</div>
      )}
      {!resultado && (
        <button
          type="button" disabled={bloqueado || lugar.some((x) => x === null)}
          onClick={() => onSubmit(lugar as string[], { n_teclas: 0, n_borrados: 0, t_escritura: Math.round(performance.now() - t0) / 1000 })}
          className="rounded-[11px] bg-[var(--ink)] px-5 py-3 font-medium text-[var(--on-ink)] shadow-[3px_3px_0_var(--lila)] btn-duro disabled:opacity-60"
        >{t("practica.comprobar")}</button>
      )}
    </div>
  );
}
