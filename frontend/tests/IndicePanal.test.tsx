import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IndicePanal } from "../src/components/IndicePanal";
import type { Hex } from "../src/api";

const h = (c: string, s: string, sn: string, t: string, tn: string, p = 0): Hex =>
  ({ concepto_id: c, nombre: c, subtema_id: s, subtema: sn, tema: tn, tema_id: t, color: "#B05A8F", percent: p }) as Hex;
const hexes = [h("c1", "s1", "La escasez", "t1", "Decisiones", 40), h("c3", "s1", "La escasez", "t1", "Decisiones", 60), h("c2", "s2", "Mercados", "t2", "Sistemas", 10)];
const abrir = () => userEvent.click(screen.getByRole("button", { name: "Índice del panal" }));

describe("IndicePanal", () => {
  it("muestra_titulo_resumen_y_temas_plegados_con_su_porcentaje", async () => {
    render(<IndicePanal hexes={hexes} subtemas={[{ id: "s1", percent: 50 }, { id: "s2", percent: 10 }]} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await abrir();
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(within(dlg).getByText("2 temas · 2 subtemas · 3 conceptos")).toBeInTheDocument();
    const tema = within(dlg).getByRole("button", { name: /Decisiones/ });
    expect(tema).toHaveAttribute("aria-expanded", "false");
    expect(tema).toHaveTextContent("50 %");
    expect(within(dlg).queryByRole("button", { name: /La escasez/ })).toBeNull();
  });

  it("desplegar_un_tema_muestra_sus_subtemas_y_elegir_uno_lleva_a_su_tira", async () => {
    document.body.insertAdjacentHTML("beforeend", '<button id="sub-s2">fila</button>');
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<IndicePanal hexes={hexes} />);
    await abrir();
    const tema = screen.getByRole("button", { name: /Sistemas/ });
    await userEvent.click(tema);
    expect(tema).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(screen.getByRole("button", { name: /Mercados/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement?.id).toBe("sub-s2");
  });

  it("escape_cierra_y_devuelve_el_foco_al_boton", async () => {
    render(<IndicePanal hexes={hexes} />);
    await abrir();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Índice del panal" }));
  });

  it("el_boton_cerrar_cierra", async () => {
    render(<IndicePanal hexes={hexes} />);
    await abrir();
    await userEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
