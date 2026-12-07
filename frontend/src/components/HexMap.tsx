import type { Hex } from "../api";
import { t } from "../i18n";
import { sinPrefijoTema } from "../rotulo";


interface Sub { id: string; nombre: string; hexes: Hex[] }
export interface Tema { id: string; nombre: string; subtemas: Sub[] }

export function group(hexes: Hex[]): Tema[] {
  const temas: Tema[] = [];
  for (const h of hexes) {
    let tema = temas.find((x) => x.id === h.tema_id);
    if (!tema) temas.push((tema = { id: h.tema_id, nombre: h.tema, subtemas: [] }));
    let sub = tema.subtemas.find((s) => s.id === h.subtema_id);
    if (!sub) tema.subtemas.push((sub = { id: h.subtema_id, nombre: h.subtema, hexes: [] }));
    sub.hexes.push(h);
  }
  return temas;
}

const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

/** Tramo de tono de un concepto: 0 sin empezar, 1 hasta 39 %, 2 hasta 79 %, 3 desde 80 %. */
export const tramo = (p: number) => (p <= 0 ? 0 : p < 40 ? 1 : p < 80 ? 2 : 3);

/** Panal de dominio: una tira por subtema (un hexágono mínimo por concepto), agrupada por tema. Un solo color: el de la asignatura. */
export function HexMap({ hexes, onSelect, onPracticarTema, subtemas }: {
  hexes: Hex[];
  onSelect: (subtemaId: string) => void;
  onPracticarTema?: (temaId: string) => void;
  /** % de subtema calculado por el backend; si falta, se usa la media de sus conceptos. */
  subtemas?: { id: string; percent: number }[];
}) {
  const temas = group(hexes);
  const base = hexes[0]?.color ?? "";
  const subPct = (s: Sub) => Math.round(subtemas?.find((x) => x.id === s.id)?.percent ?? mean(s.hexes.map((h) => h.percent)));
  return (
    <>
      {temas.map((tema, ti) => (
        <section key={tema.id} className="tema" style={{ "--c": base } as React.CSSProperties} aria-labelledby={`tema-${ti}`}>
          <div className="tema-head">
            <h2 id={`tema-${ti}`}>{sinPrefijoTema(tema.nombre)}</h2>
            {/* shortcut: % de tema como media de conceptos, el backend no lo envía; usar el suyo si llega */}
            <span className="tema-pct">{mean(tema.subtemas.flatMap((s) => s.hexes.map((h) => h.percent)))}&nbsp;%</span>
            {onPracticarTema && (
              <button type="button" className="tema-practicar" aria-label={`${t("panal.practicarTema")} ${sinPrefijoTema(tema.nombre)}`} onClick={() => onPracticarTema(tema.id)}>
                {t("panal.practicarTema")}
              </button>
            )}
          </div>
          {tema.subtemas.map((s) => {
            const pct = subPct(s);
            return (
              <button key={s.id} id={`sub-${s.id}`} type="button" className="fila-tira" aria-label={`${s.nombre}, ${pct} ${t("panal.porCientoDominio")}`} onClick={() => onSelect(s.id)}>
                <span className="fila-cuerpo">
                  <span className="fila-nombre">{s.nombre}</span>
                  <span className="tira" aria-hidden="true">
                    {s.hexes.map((h) => <i key={h.concepto_id} data-tramo={tramo(h.percent)} />)}
                  </span>
                </span>
                <span className="fila-pct" data-testid={`subtema-pct-${s.id}`}>{pct}&nbsp;%</span>
                <svg className="fila-flecha" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            );
          })}
        </section>
      ))}
    </>
  );
}
