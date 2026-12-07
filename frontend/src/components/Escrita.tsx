import { useEffect, useRef, useState } from "react";
import type { AnswerResult } from "../api";
import { compararLetras, masCercana, mismaForma, type Segmento } from "../diff";
import { t } from "../i18n";

export interface Palabra { antes: string; despues: string }

// shortcut: el hueco se detecta en el enunciado («pàgin_s»); si hace falta más de un hueco por palabra, pasar a un campo propio en el banco.
const HUECO = /^(.+?):\s*«([^«»_]*)_([^«»_]*)»\.?$/;

const ERROR_FRASE = /^Troba l'error i corregeix-lo:\s*«(.+?)»\.?$/;
/** «Troba l'error»: las palabras de la frase para tocarlas, o null si el enunciado no es de ese tipo. */
export function fraseConError(enunciado: string): string[] | null {
  const m = ERROR_FRASE.exec(enunciado);
  return m ? m[1].split(/\s+/).filter(Boolean) : null;
}

/** Enunciado con la palabra entre « » y un solo «_»: título y trozos de palabra a cada lado del hueco, o null. */
export function huecoEnPalabra(enunciado: string): (Palabra & { titulo: string }) | null {
  const m = HUECO.exec(enunciado.trim());
  return m ? { titulo: m[1], antes: m[2], despues: m[3] } : null;
}

function Letras({ segs, malo }: { segs: Segmento[]; malo: string }) {
  return <>{segs.map((s, k) => (s.ok ? <span key={k}>{s.texto}</span> : <mark key={k} className={`rounded-sm bg-transparent font-bold ${malo}`}>{s.texto}</mark>))}</>;
}

/** «Escribiste X, lo correcto es Y» con las letras que difieren marcadas. */
function Diferencia({ escrito, esperado, palabra }: { escrito: string; esperado: string[]; palabra?: Palabra }) {
  const forma = masCercana(escrito, esperado);
  if (!forma || !escrito.trim()) return null;
  const d = compararLetras(escrito, forma);
  const a = palabra?.antes ?? "", z = palabra?.despues ?? "";
  const larga = (a + forma + z).length > 16;
  return (
    <div role="group" aria-label={`Escribiste ${a}${escrito.trim()}${z}, lo correcto es ${a}${forma}${z}`} className="flex w-full flex-col gap-3">
      <div className="flex flex-col items-center gap-2 rounded-[16px] border-2 border-[var(--ko)] bg-[var(--ko-soft)] px-4 py-3">
        <span className="text-xs font-semibold tracking-[.1em] text-[var(--ink-3)] uppercase">{t("practica.hasEscrito")}</span>
        <span className={`${larga ? "text-xl" : "text-3xl"} text-center font-medium tracking-[.03em]`}>{a}<Letras segs={d.tu} malo="text-[var(--ko)] underline decoration-wavy underline-offset-[6px]" />{z}</span>
      </div>
      <div className="flex flex-col items-center gap-2 rounded-[16px] border-2 border-[var(--ok)] bg-[var(--ok-soft)] px-4 py-3">
        <span className="text-xs font-semibold tracking-[.1em] text-[var(--ok)] uppercase">{t("practica.correcte")}</span>
        <span className={`${larga ? "text-xl" : "text-3xl"} text-center font-medium tracking-[.03em]`}>{a}<Letras segs={d.correcto} malo="text-[var(--ok)] font-semibold underline underline-offset-[6px]" />{z}</span>
      </div>
    </div>
  );
}

interface Props {
  etiquetas: string[];
  /** Un solo hueco dentro de una palabra: el campo se escribe entre sus dos trozos. */
  palabra?: Palabra | null;
  /** «Troba l'error»: palabras de la frase; tocarlas rellena el primer hueco. */
  frase?: string[] | null;
  disabled: boolean;
  resultado: AnswerResult["campos"];
  onSubmit: (valores: string[], stats: Record<string, number>) => void;
  /** Corrección activa terminada escribiendo (no al saltarla): segundos que tardó y huecos copiados. */
  onCopia?: (d: { t_copia: number; n_copias: number }) => void;
  /** Avisa de si ya se puede seguir: falta escribir bien lo fallado (corrección activa) salvo que se salte. */
  onCopiaLista?: (lista: boolean) => void;
  /** «Continuar sense copiar-la» pasa directamente a la siguiente pregunta. */
  onSeguir?: () => void;
}

/** Una caja por hueco (gerundi, participi...) . Enter pasa al hueco siguiente y envía en el último. */
export function Escrita({ etiquetas, palabra, frase, disabled, resultado, onSubmit, onCopiaLista, onCopia, onSeguir }: Props) {
  const [valores, setValores] = useState<string[]>(() => etiquetas.map(() => ""));
  const cajas = useRef<(HTMLInputElement | null)[]>([]);
  const [copias, setCopias] = useState<string[]>(() => etiquetas.map(() => ""));
  const [omitida, setOmitida] = useState(false);
  const [vacio, setVacio] = useState(false); // se intentó comprobar con un hueco vacío
  const falladas = (resultado ?? []).map((r, i) => (r.correcto ? -1 : i)).filter((i) => i >= 0);
  const lista = omitida || falladas.every((i) => mismaForma(copias[i], resultado![i].esperado));
  useEffect(() => { onCopiaLista?.(lista); }, [lista, onCopiaLista]);
  // señales de duda al escribir: teclas, borrados y tiempo desde la primera tecla hasta enviar
  const teclas = useRef({ n: 0, borrados: 0, t0: null as number | null });
  const copiaDesde = useRef<number | null>(null);
  // al fallar, la palabra mal escrita, la correcta y el campo de copia suben bajo la cabecera: la hoja inferior fija ocupa el resto
  const primera = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (falladas.length === 0) return;
    primera.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
    const ajustar = () => { // tras subir, si la hoja fija tapa el campo de copia, se sube lo justo para dejarlo a la vista
      const campo = document.getElementById(`copia-${falladas[0]}`), hoja = document.querySelector(".pq-sheet");
      if (!campo || !hoja || getComputedStyle(hoja).position !== "fixed") return;
      const falta = campo.getBoundingClientRect().bottom + 16 - hoja.getBoundingClientRect().top;
      if (falta > 0) window.scrollBy?.({ top: falta });
    };
    const ids = [450, 1000].map((ms) => window.setTimeout(ajustar, ms)); // la hoja entra con animación: se mide dos veces
    return () => ids.forEach((id) => window.clearTimeout(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [falladas.length > 0]);
  useEffect(() => {
    if (falladas.length === 0) return;
    if (copiaDesde.current === null) copiaDesde.current = performance.now();
    if (lista && !omitida) onCopia?.({ t_copia: Math.round((performance.now() - copiaDesde.current) / 100) / 10, n_copias: falladas.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, falladas.length > 0]);

  const [sel, setSel] = useState<[number, number] | null>(null);
  function tocar(i: number) {
    let n: [number, number] | null = [i, i];
    if (sel && sel[0] === i && sel[1] === i) n = null;
    else if (sel && sel[1] > sel[0] && i === sel[1]) n = [sel[0], i - 1];
    else if (sel && sel[1] > sel[0] && i === sel[0]) n = [i + 1, sel[1]];
    else if (sel && i === sel[1] + 1 && i - sel[0] < 3) n = [sel[0], i];
    else if (sel && i === sel[0] - 1 && sel[1] - i < 3) n = [i, sel[1]];
    setSel(n);
    poner(0, n && frase ? frase.slice(n[0], n[1] + 1).join(" ").replace(/[.,;:!?]+$/, "") : "");
  }
  function poner(i: number, v: string) {
    setValores((vs) => vs.map((x, j) => (j === i ? v : x)));
  }
  return (
    <form
      className="mt-5 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const hueco = valores.findIndex((v) => !v.trim());
        if (hueco >= 0) { setVacio(true); cajas.current[hueco]?.focus(); return; } // no sabe = que escriba al menos una letra
        setVacio(false);
        const k = teclas.current;
        onSubmit(valores.map((v) => v.trim()), { n_teclas: k.n, n_borrados: k.borrados, t_escritura: k.t0 === null ? 0 : Math.round(performance.now() - k.t0) / 1000 });
      }}
    >
      {frase && (
        <div className="pq-frase" role="group" aria-label={t("practica.tocaIncorrecta")}>
          <p className="w-full text-[13px] text-[var(--ink-3)]">{t("practica.tocaIncorrecta")}</p>
          {frase.map((w, i) => (
            <button key={i} type="button" disabled={disabled} aria-pressed={!!sel && i >= sel[0] && i <= sel[1]} onClick={() => tocar(i)} className="pq-pal">{w}</button>
          ))}
        </div>
      )}
      {etiquetas.length > 1 && !frase && !resultado && <p className="rounded-[16px] border border-[var(--rule)] bg-[var(--card)] px-4 py-3.5 text-[15px] text-[var(--ink-2)]">{t("practica.unaFormaPorCampo")}</p>}
      {etiquetas.map((et, i) => {
        const r = resultado?.[i];
        if (palabra) {
          const grande = (palabra.antes + palabra.despues).length <= 6;
          const campoClase = `pq-hueco ${grande ? "pq-hueco-g" : ""}`;
          return (
            <div key={i} ref={r && !r.correcto && i === falladas[0] ? primera : undefined} className="scroll-mt-[76px] space-y-4">
              {(!r || r.correcto) && (
                <div className="flex flex-col items-center gap-3 rounded-[16px] border border-[var(--rule)] bg-[var(--card)] px-4 py-8">
                  <div className={`pq-palabra ${grande ? "pq-palabra-g" : ""}`}>
                    <span>{palabra.antes}</span>
                    <label htmlFor={`escrita-${i}`} className="sr-only">{et || t("practica.tuRespuesta")}</label>
                    <input
                      id={`escrita-${i}`} ref={(el) => { cajas.current[i] = el; }} autoFocus={i === 0} autoComplete="off" autoCorrect="off" autoCapitalize="none"
                      spellCheck={false} lang="ca" value={valores[i]} disabled={disabled} size={Math.max(2, valores[i].length)}
                      onChange={(e) => poner(i, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") {
                          teclas.current.t0 ??= performance.now();
                          teclas.current.n += 1;
                          if (e.key === "Backspace" || e.key === "Delete") teclas.current.borrados += 1;
                        }
                        if (e.key === "Enter" && i < etiquetas.length - 1) { e.preventDefault(); cajas.current[i + 1]?.focus(); }
                      }}
                      className={`${campoClase} ${r?.correcto ? "pq-hueco-ok" : ""}`}
                    />
                    <span>{palabra.despues}</span>
                  </div>
                  {!r && <p className="text-center text-[13px] text-[var(--ink-3)]">{t("practica.escribeEnHueco")}</p>}
                </div>
              )}
              {r && !r.correcto && <Diferencia escrito={valores[i]} esperado={r.esperado} palabra={palabra} />}
              {r && !r.correcto && (
                <div className="flex flex-col items-center gap-1.5">
                  <label htmlFor={`copia-${i}`} className="text-[13px] font-semibold tracking-[.08em] text-[var(--ink-2)] uppercase">{t("practica.escribelaBien")}</label>
                  <div className="pq-palabra">
                    <span>{palabra.antes}</span>
                    <input
                      id={`copia-${i}`} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} lang="ca"
                      value={copias[i]} size={Math.max(2, copias[i].length)} disabled={omitida || mismaForma(copias[i], r.esperado)}
                      onChange={(e) => setCopias((cs) => cs.map((c, j) => (j === i ? e.target.value : c)))}
                      className={`pq-hueco ${mismaForma(copias[i], r.esperado) ? "pq-hueco-ok" : ""}`}
                    />
                    <span>{palabra.despues}</span>
                  </div>
                </div>
              )}
            </div>
          );
        }
        return (
          <div key={i} ref={r && !r.correcto && i === falladas[0] ? primera : undefined} className="flex scroll-mt-[76px] flex-col gap-2">
            <label htmlFor={`escrita-${i}`} hidden={!!r && !r.correcto} className="text-[13px] font-semibold tracking-[.08em] text-[var(--ink-2)] uppercase">{et || t("practica.tuRespuesta")}</label>
            <input
              id={`escrita-${i}`} ref={(el) => { cajas.current[i] = el; }} autoFocus={i === 0} autoComplete="off" autoCorrect="off" autoCapitalize="none"
              spellCheck={false} lang="ca" value={valores[i]} disabled={disabled} hidden={!!r && !r.correcto}
              onChange={(e) => poner(i, e.target.value)}
              onKeyDown={(e) => {
                if (e.key.length === 1 || e.key === "Backspace" || e.key === "Delete") {
                  teclas.current.t0 ??= performance.now();
                  teclas.current.n += 1;
                  if (e.key === "Backspace" || e.key === "Delete") teclas.current.borrados += 1;
                }
                if (e.key === "Enter" && i < etiquetas.length - 1) { e.preventDefault(); cajas.current[i + 1]?.focus(); } }}
              className={`pq-campo-g w-full rounded-[11px] border-2 px-4 transition-colors duration-150 focus-visible:border-[var(--lila)] ${
                r ? (r.correcto ? "border-[var(--ok)] bg-[var(--ok-soft)]" : "border-[var(--ko)] bg-[var(--ko-soft)]") : "border-[var(--rule-2)]"
              }`}
            />
            {r && !r.correcto && <Diferencia escrito={valores[i]} esperado={r.esperado} palabra={palabra ?? undefined} />}
            {r && !r.correcto && (
              <div className="flex w-full flex-wrap items-center gap-3">
                <label htmlFor={`copia-${i}`} className="sr-only">{t("practica.escribelaBien")}</label>
                <input
                  id={`copia-${i}`} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} lang="ca"
                  placeholder={t("practica.escribelaBien")} value={copias[i]} disabled={omitida || mismaForma(copias[i], r.esperado)}
                  onChange={(e) => setCopias((cs) => cs.map((c, j) => (j === i ? e.target.value : c)))}
                  className={`pq-campo-g w-full rounded-[11px] border-2 px-4 transition-colors duration-150 ${mismaForma(copias[i], r.esperado) ? "border-[var(--ok)] bg-[var(--ok-soft)]" : "border-[var(--rule-2)]"}`}
                />
                {mismaForma(copias[i], r.esperado) && <span aria-hidden="true" className="text-[var(--ok)]">✓</span>}
              </div>
            )}
          </div>
        );
      })}
      {vacio && !resultado && <p role="alert" className="text-sm text-[var(--ko)]">{t("practica.escribeAlgo")}</p>}
      {!resultado && (
        <button type="submit" disabled={disabled} className="rounded-[11px] bg-[var(--ink)] px-5 py-3 font-medium text-[var(--on-ink)] shadow-[3px_3px_0_var(--lila)] btn-duro disabled:opacity-60">
          {t("practica.comprobar")}
        </button>
      )}
      {falladas.length > 0 && !lista && (
        <div className="space-y-1">
          <p className="text-sm text-[var(--ink-3)]">{t("practica.copiaAyuda")}</p>
          <button type="button" className="text-sm font-medium text-[var(--ink-2)] underline underline-offset-4" onClick={() => { setOmitida(true); onSeguir?.(); }}>{t("practica.seguirSinCopiar")}</button>
        </div>
      )}
    </form>
  );
}
