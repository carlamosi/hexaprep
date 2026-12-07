import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Hex } from "../src/api";
import { HexMap } from "../src/components/HexMap";

const hex = (over: Partial<Hex>): Hex => ({
  concepto_id: "c1", nombre: "Coste de oportunidad", subtema_id: "s1", subtema: "La escasez",
  tema: "Decisiones", tema_id: "t1", color: "#B05A8F", percent: 0, ...over,
});

const HEXES: Hex[] = [
  hex({ concepto_id: "c1", nombre: "Coste de oportunidad", percent: 40 }),
  hex({ concepto_id: "c2", nombre: "Frontera de posibilidades", percent: 75 }),
  hex({ concepto_id: "c3", nombre: "El mercado", subtema_id: "s2", subtema: "Agentes", tema: "Sistemas", tema_id: "t2", percent: 10 }),
];

describe("HexMap (tiras por subtema)", () => {
  it("renders_zero_percent_strips_on_first_run", () => {
    const zeros = HEXES.map((h) => ({ ...h, percent: 0 }));
    const { container } = render(<HexMap hexes={zeros} onSelect={() => {}} />);
    expect(screen.getAllByRole("button")).toHaveLength(2); // una fila por subtema
    expect(screen.getByRole("button", { name: "La escasez, 0 por ciento de dominio" })).toBeInTheDocument();
    for (const m of container.querySelectorAll(".tira i")) expect(m).toHaveAttribute("data-tramo", "0");
    // Sin mensajes: el único texto son títulos, nombres y porcentajes.
    expect(container.querySelector("[role=status], [role=alert], .message")).toBeNull();
    expect(container.textContent).not.toMatch(/empieza|todavía|aún|bienvenid|días/i);
  });

  it("each_concept_is_a_mini_hex_whose_tone_follows_its_percent", () => {
    const hexes = [...HEXES, hex({ concepto_id: "c4", percent: 5 }), hex({ concepto_id: "c5", percent: 90 })];
    const { container } = render(<HexMap hexes={hexes} onSelect={() => {}} />);
    const fila = screen.getByRole("button", { name: /^La escasez/ });
    const tramos = Array.from(fila.querySelectorAll(".tira i")).map((m) => m.getAttribute("data-tramo"));
    expect(tramos).toEqual(["2", "2", "1", "3"]); // 40, 75, 5, 90
    expect(container.querySelector(".tira")).toHaveAttribute("aria-hidden", "true");
  });

  it("click_on_the_row_calls_onSelect_with_the_subtema", async () => {
    const onSelect = vi.fn();
    render(<HexMap hexes={HEXES} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: /^Agentes/ }));
    expect(onSelect).toHaveBeenCalledWith("s2");
  });

  it("practice_button_per_tema_calls_onPracticarTema", async () => {
    const onPracticarTema = vi.fn();
    render(<HexMap hexes={HEXES} onSelect={() => {}} onPracticarTema={onPracticarTema} />);
    await userEvent.click(screen.getByRole("button", { name: "Practicar tema Sistemas" }));
    expect(onPracticarTema).toHaveBeenCalledWith("t2");
  });

  it("all_temas_and_subtemas_share_the_subject_colour", () => {
    const hexes = [...HEXES, hex({ concepto_id: "c4", subtema_id: "s3", subtema: "Otro", percent: 5 })];
    const { container } = render(<HexMap hexes={hexes} onSelect={() => {}} />);
    const colores = Array.from(container.querySelectorAll<HTMLElement>(".tema")).map((t) => t.style.getPropertyValue("--c"));
    expect(new Set(colores).size).toBe(1);
    expect(colores[0]).toBe("#B05A8F");
    expect(container.querySelector(".fila-tira[style]")).toBeNull(); // los subtemas no tienen color propio
  });

  it("keyboard_focus_visible", async () => {
    const onSelect = vi.fn();
    render(<HexMap hexes={HEXES} onSelect={onSelect} />);
    const user = userEvent.setup();
    await user.tab();
    const first = screen.getByRole("button", { name: /^La escasez/ });
    expect(first).toHaveFocus();
    expect(first).toHaveClass("fila-tira");
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenLastCalledWith("s1");
    await user.keyboard(" ");
    expect(onSelect).toHaveBeenCalledTimes(2);
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/components/hexmap.css", "utf-8");
    expect(css).toMatch(/\.fila-tira:focus-visible\s*\{[^}]*outline:[^}]*var\(--lila-ink\)/);
  });

  it("groups_by_tema_and_subtema_in_order", () => {
    render(<HexMap hexes={HEXES} onSelect={() => {}} />);
    const temas = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(temas).toEqual(["Decisiones", "Sistemas"]);
    expect(screen.getByRole("button", { name: "La escasez, 58 por ciento de dominio" })).toBeInTheDocument();
    // % de subtema: media de sus conceptos cuando no llega del backend.
    expect(screen.getByTestId("subtema-pct-s1")).toHaveTextContent("58");
  });

  it("uses_the_backend_percent_of_the_subtema_when_it_arrives", () => {
    render(<HexMap hexes={HEXES} onSelect={() => {}} subtemas={[{ id: "s1", percent: 71 }]} />);
    expect(screen.getByTestId("subtema-pct-s1")).toHaveTextContent("71");
    expect(screen.getByRole("button", { name: "La escasez, 71 por ciento de dominio" })).toBeInTheDocument();
  });
});
