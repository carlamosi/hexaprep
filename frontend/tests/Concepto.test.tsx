import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Concepto } from "../src/pages/Concepto";
import { Subtopic } from "../src/pages/Subtopic";
import type { MapResponse } from "../src/api";

const manana = new Date(Date.now() + 36 * 3600_000).toISOString();
const DATOS = { concepto_id: "c1", nombre: "Masculins dubtosos", subtema_id: "s1", subtema: "Gènere dels noms", percent: 64,
  proximo_repaso: manana, recientes: [true, true, false, true], trampas: [{ trampa: "la ret", n: 3 }, { trampa: "la pendent", n: 1 }] };
const MAP: MapResponse = {
  asignatura: "Català", percent: 30,
  hexes: [{ concepto_id: "c1", nombre: "Masculins dubtosos", subtema_id: "s1", subtema: "Gènere dels noms", tema: "T", tema_id: "t1", color: "#B05A8F", percent: 64 }],
  subtemas: [{ id: "s1", nombre: "Gènere dels noms", percent: 64 }],
};
const mk = () => ({ getConcepto: vi.fn().mockResolvedValue(DATOS), getMap: vi.fn().mockResolvedValue(MAP),
  createSession: vi.fn().mockResolvedValue({ sesion_id: "x", aviso: null }), nextQuestion: vi.fn().mockResolvedValue(null),
  answer: vi.fn(), reportQuestion: vi.fn() });

describe("Concepto", () => {
  it("muestra_dominio_repaso_trampas_y_ultimas_respuestas", async () => {
    render(<Concepto asignaturaId="a1" conceptoId="c1" client={mk()} onBack={vi.fn()} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Masculins dubtosos" })).toBeInTheDocument();
    expect(screen.getByText(/64 % dominado/)).toHaveTextContent("próximo repaso mañana");
    expect(screen.getByText("la ret")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Últimas respuestas" }).children).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Gènere dels noms" })).toBeInTheDocument();
  });

  it("practicar_abre_una_sesion_solo_de_ese_concepto", async () => {
    const client = mk();
    render(<Concepto asignaturaId="a1" conceptoId="c1" client={client} onBack={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Practicar este concepto" }));
    await vi.waitFor(() => expect(client.createSession).toHaveBeenCalledWith("repaso_subtema",
      { asignatura_id: "a1", subtema_id: "s1", concepto_id: "c1" }));
  });

  it("las_filas_del_subtema_llevan_al_concepto", async () => {
    const onConcepto = vi.fn();
    render(<Subtopic asignaturaId="a1" subtemaId="s1" client={mk()} onBack={vi.fn()} onConcepto={onConcepto} />);
    await userEvent.click(await screen.findByRole("button", { name: /Masculins dubtosos/ }));
    expect(onConcepto).toHaveBeenCalledWith("c1");
  });
});
