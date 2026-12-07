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
      if (!movido.current || u.type === "pointercancel") { movido.current = false; return; }
      const zona = document.elementFromPoint(u.clientX, u.clientY)?.closest<HTMLElement>("[data-col]");
      if (zona) colocar(i, zona.dataset.col || null);
      window.setTimeout(() => { movido.current = false; }, 0); // el click que sigue al arrastre ya pasó; el próximo toque cuenta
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
      const estado = sel === i ? "border-[var(--lila)] bg-[var(--lila-soft,transparent)] ring-2 ring-[var(--lila)]" : "border-[var(--rule-2)] bg-[var(--paper,transparent)]";
      return (
        <div key={i} className="flex flex-col items-start gap-1">
          <button
            type="button" disabled={bloqueado} aria-pressed={sel === i}
            onPointerDown={(e) => empezar(e, i)}
            onClick={() => { if (movido.current) { movido.current = false; return; } setSel(sel === i ? null : i); }}
            className={`min-h-11 cursor-grab touch-none select-none rounded-[11px] border px-4 text-lg transition-colors duration-150 active:cursor-grabbing ${fantasma?.i === i ? "opacity-40" : ""} ${estado}`}
          >{p}</button>
        </div>
      );
    });
  }

  if (resultado) {
    const bien = resultado.filter((r) => r.correcto).length;
    const hexa = "[clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]";
    return (
      <div className="mt-5 space-y-4">
        <p className="text-lg font-medium">{`${bien} de ${palabras.length} ${t("practica.bienColocadas")}`}</p>
        <div className="space-y-2">
          {columnas.map((col, n) => (
            <div key={col} className="flex items-center gap-3 rounded-[16px] border-[1.5px] border-[var(--rule-2)] bg-[var(--card)] px-3.5 py-2">
              <span aria-hidden="true" className={`inline-flex h-[38px] w-[34px] flex-none items-center justify-center bg-[var(--lila-tint)] text-sm font-semibold text-[var(--lila-ink)] ${hexa}`}>{n + 1}</span>
              <div className="flex min-w-0 flex-col gap-1">
                <strong className="text-sm font-semibold">{col}</strong>
                <div className="flex flex-wrap gap-1.5">
                  {palabras.map((p, i) => ({ p, i })).filter(({ i }) => lugar[i] === col).map(({ p, i }) => {
                    const ok = resultado[i]?.correcto;
                    return <span key={i} className={`rounded-[14px] border-[1.5px] px-3 py-1 text-[15px] ${ok ? "border-[var(--ok)] bg-[var(--ok-soft)] text-[var(--ok)]" : "border-[var(--ko)] bg-[var(--ko-soft)] text-[var(--ko)]"}`}>{`${p} ${ok ? "✓" : "✗"}`}</span>;
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
        {palabras.map((p, i) => ({ p, i, r: resultado[i] })).filter(({ r }) => r && !r.correcto).map(({ p, i, r }) => (
          <div key={i} className="space-y-2 rounded-[16px] border-[1.5px] border-[var(--ko)] bg-[var(--card)] px-3.5 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <strong className="text-[22px] font-semibold">{p}</strong>
              <span className="text-[13px] text-[var(--ko)]">{t("practica.loPusisteEn")} {lugar[i]}</span>
            </div>
            <p data-fallo className="inline-block rounded-[14px] border-[1.5px] border-[var(--ok)] bg-[var(--ok-soft)] px-3 py-1 text-sm font-semibold text-[var(--ok)]">{p} → {r.esperado[0]}</p>
            {r.nota && <p className="text-sm leading-[1.45]">{r.nota}</p>}
          </div>
        ))}
      </div>
    );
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
