import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Subtopic } from "../src/pages/Subtopic";
import type { MapResponse } from "../src/api";

const hx = (id: string, nombre: string, percent: number) =>
  ({ concepto_id: id, nombre, subtema_id: "s1", subtema: "Gènere dels noms", tema: "T1", tema_id: "t1", color: "#B05A8F", percent });
const MAP: MapResponse = {
  asignatura: "Català", percent: 30,
  hexes: [hx("c1", "Masculins dubtosos", 82), hx("c2", "Femenins dubtosos", 64), hx("c3", "Noms de professions", 33), hx("c4", "Plurals especials", 0)],
  subtemas: [{ id: "s1", nombre: "Gènere dels noms", percent: 62 }],
};
const client = { getMap: vi.fn().mockResolvedValue(MAP), createSession: vi.fn(), nextQuestion: vi.fn(), answer: vi.fn(), reportQuestion: vi.fn() };

describe("Subtopic (vista)", () => {
  it("muestra_el_hexagono_con_el_porcentaje_el_resumen_y_el_estado_de_cada_concepto", async () => {
    render(<Subtopic asignaturaId="a1" subtemaId="s1" client={client} onBack={vi.fn()} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Gènere dels noms" })).toBeInTheDocument();
    expect(screen.getByTestId("subtema-hex")).toHaveTextContent("62 %");
    expect(screen.getByText("4 conceptos · 1 dominados")).toBeInTheDocument();
    const fila = (n: string) => screen.getByText(n).closest("li")!;
    expect(fila("Masculins dubtosos")).toHaveTextContent("Dominado");
    expect(fila("Femenins dubtosos")).toHaveTextContent("En curso");
    expect(fila("Noms de professions")).toHaveTextContent("Pide repaso");
    expect(fila("Plurals especials")).toHaveTextContent("Sin empezar");
    expect(fila("Masculins dubtosos").querySelector("i")).toHaveAttribute("data-tramo", "3");
  });
});
