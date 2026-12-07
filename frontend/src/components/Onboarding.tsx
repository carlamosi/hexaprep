import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { t } from "../i18n";

const KEY = "hexaprep.guia";
export const ABRIR_GUIA = "hexaprep:guia";
/** Cada paso señala un elemento real de la pantalla; si no está (otra pantalla), la tarjeta sale centrada sin recorte. */
const PASOS = [
  { k: "panal", sel: ".fila-tira" },
  { k: "indice", sel: ".banner-indice" },
  { k: "asignatura", sel: ".asig-btn" },
  { k: "practicar", sel: ".st-practicar button" },
] as const;
const MARGEN = 6;

function yaVista(): boolean {
  if (navigator.webdriver) return true; // los navegadores automatizados (Playwright) no ven la guía: taparía la prueba
  try { return localStorage.getItem(KEY) === "1"; } catch { return true; } // sin almacenamiento no se insiste
}

/** Rectángulo del elemento señalado, vuelto a medir al cambiar el tamaño de la ventana. */
function useHueco(sel: string, activo: boolean) {
  const [r, setR] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!activo) return;
    const medir = () => setR(document.querySelector(sel)?.getBoundingClientRect() ?? null);
    const el = document.querySelector(sel);
    const fuera = el ? el.getBoundingClientRect().top > window.innerHeight * 0.6 : false;
    if (fuera) el?.scrollIntoView?.({ block: "center" });
    medir();
    let n = 0;
    const espera = window.setInterval(() => { // el elemento puede tardar en aparecer (datos o cambio de pantalla)
      if (document.querySelector(sel) || ++n > 25) { window.clearInterval(espera); medir(); }
    }, 120);
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, true);
    return () => { window.clearInterval(espera); window.removeEventListener("resize", medir); window.removeEventListener("scroll", medir, true); };
  }, [sel, activo]);
  return r && r.width > 0 ? r : null;
}

/** Guía de 4 pasos sobre la pantalla real: solo la primera vez, y se repite con el botón de Perfil (evento ABRIR_GUIA). */
export function Onboarding() {
  const [paso, setPaso] = useState<number | null>(() => (yaVista() ? null : 0));
  const previo = useRef<Element | null>(null);
  useEffect(() => {
    const abrir = () => setPaso(0);
    window.addEventListener(ABRIR_GUIA, abrir);
    return () => window.removeEventListener(ABRIR_GUIA, abrir);
  }, []);
  const hueco = useHueco(PASOS[paso ?? 0].sel, paso !== null);
  useEffect(() => {
    if (paso === 0 && !previo.current) previo.current = document.activeElement;
  }, [paso]);
  if (paso === null) return null;
  const cerrar = () => {
    try { localStorage.setItem(KEY, "1"); } catch { /* opcional */ }
    setPaso(null);
    if (window.location.hash.startsWith("#subtema")) window.location.hash = "#panal"; // el cuarto paso abre un subtema: se vuelve al panal
    (previo.current as HTMLElement | null)?.focus?.();
    previo.current = null;
  };
  const { k } = PASOS[paso];
  const ultimo = paso === PASOS.length - 1;
  const debajo = !hueco || hueco.bottom + 16 + 250 < window.innerHeight;
  const posicion: React.CSSProperties = !hueco ? { top: "50%", transform: "translateY(-50%)" }
    : debajo ? { top: hueco.bottom + MARGEN + 14 } : { bottom: window.innerHeight - hueco.top + MARGEN + 14 };
  return (
    <div role="dialog" aria-modal="true" aria-label={t("guia.titulo")} className={`fixed inset-0 z-50${hueco ? "" : " bg-[var(--ink)]/60"}`}
      onKeyDown={(e) => { if (e.key === "Escape") cerrar(); }}>
      {hueco && (
        <div aria-hidden="true" data-testid="guia-hueco" className="pointer-events-none fixed rounded-[16px] shadow-[0_0_0_2000px_rgb(35_29_39/.66),inset_0_0_0_3px_#fff]"
          style={{ left: hueco.left - MARGEN, top: hueco.top - MARGEN, width: hueco.width + MARGEN * 2, height: hueco.height + MARGEN * 2 }} />
      )}
      <button type="button" onClick={cerrar} className="absolute right-2.5 top-2 z-10 min-h-11 px-3.5 text-[15px] font-medium text-white underline underline-offset-4">{t("guia.saltar")}</button>
      <div className="absolute inset-x-4 mx-auto max-w-md rounded-[22px] bg-[var(--card)] p-5 shadow-[0_18px_44px_rgb(20_6_26/.45)]" style={posicion}>
        <p className="sr-only">{paso + 1} de {PASOS.length}</p>
        <h2 className="text-[21px] font-semibold">{t(`guia.${k}.titulo`)}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-[var(--ink-2)]">{t(`guia.${k}.texto`)}</p>
        <div className="mt-4 flex items-center justify-between gap-3">
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {PASOS.map((_, i) => <span key={i} className={`h-1.5 rounded-[3px] ${i === paso ? "w-7 bg-[var(--lila)]" : "w-2.5 bg-[var(--rule-2)]"}`} />)}
          </div>
          <button type="button" autoFocus onClick={() => {
            if (ultimo) { cerrar(); return; }
            if (k === "asignatura") document.querySelector<HTMLElement>(".fila-tira")?.click(); // abre el primer subtema para señalar «Practicar»
            setPaso(paso + 1);
          }}
            className="min-h-11 rounded-[11px] bg-[var(--ink)] px-5 py-2 font-medium text-[var(--on-ink)] shadow-[3px_3px_0_var(--lila)] btn-duro">
            {t(ultimo ? "guia.empezar" : "guia.siguiente")}
          </button>
        </div>
      </div>
    </div>
  );
}
