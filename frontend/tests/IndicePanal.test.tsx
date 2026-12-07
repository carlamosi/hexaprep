import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IndicePanal } from "../src/components/IndicePanal";
import type { Hex } from "../src/api";

const h = (c: string, s: string, sn: string, t: string, tn: string): Hex =>
  ({ concepto_id: c, nombre: c, subtema_id: s, subtema: sn, tema: tn, tema_id: t, color: "#B05A8F", percent: 0 }) as Hex;
const hexes = [h("c1", "s1", "La escasez", "t1", "Decisiones"), h("c2", "s2", "Mercados", "t2", "Sistemas")];

describe("IndicePanal", () => {
  it("abre_la_lista_de_temas_y_subtemas_y_lleva_a_la_tira_elegida", async () => {
    document.body.insertAdjacentHTML("beforeend", '<button id="sub-s2">fila</button>');
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<IndicePanal hexes={hexes} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Índice del panal" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Decisiones")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mercados" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(scroll).toHaveBeenCalled();
    expect(document.activeElement?.id).toBe("sub-s2");
  });

  it("escape_cierra_el_indice", async () => {
    render(<IndicePanal hexes={hexes} />);
    await userEvent.click(screen.getByRole("button", { name: "Índice del panal" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
