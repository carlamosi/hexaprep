import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Clasificar, columnasDe } from "../src/components/Clasificar";

describe("columnasDe", () => {
  it("lee_las_columnas_del_enunciado_y_no_confunde_otras_escritas", () => {
    expect(columnasDe("Classifica cada paraula: creixent, decreixent, hiat o res.")).toEqual(["creixent", "decreixent", "hiat", "res"]);
    expect(columnasDe("Classifica cada paraula escrivint: creixent, decreixent, hiat o res.")).toEqual(["creixent", "decreixent", "hiat", "res"]);
    expect(columnasDe("Escriu el gerundi del verb «admetre».")).toBeNull();
  });
});

const COLS = ["creixent", "hiat"];

describe("Clasificar", () => {
  it("tocar_palabra_y_luego_columna_la_coloca_y_se_envia_el_orden_de_las_palabras", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<Clasificar palabras={["quadre", "dia"]} columnas={COLS} disabled={false} resultado={undefined} onSubmit={onSubmit} />);
    const enviar = screen.getByRole("button", { name: /comprovar|comprobar/i });
    expect(enviar).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "quadre" }));
    await user.click(screen.getByRole("button", { name: /columna creixent/i }));
    await user.click(screen.getByRole("button", { name: "dia" }));
    await user.click(screen.getByRole("button", { name: /columna hiat/i }));
    await user.click(enviar);
    expect(onSubmit).toHaveBeenCalledWith(["creixent", "hiat"], expect.any(Object));
  });

  it("tras_corregir_muestra_la_columna_correcta_de_las_falladas", () => {
    render(<Clasificar palabras={["quadre", "dia"]} columnas={COLS} disabled resultado={[
      { etiqueta: "quadre", correcto: true, esperado: ["creixent"], nota: null },
      { etiqueta: "dia", correcto: false, esperado: ["hiat"], nota: null }]} onSubmit={vi.fn()} initial={["creixent", "creixent"]} />);
    expect(screen.getByText(/dia/, { selector: "[data-fallo]" })).toBeInTheDocument();
    expect(screen.getByText(/hiat/, { selector: "[data-fallo]" })).toBeInTheDocument();
  });

  it("fallado_resume_aciertos_agrupa_por_columna_con_marcas_y_explica_cada_fallo", () => {
    render(<Clasificar palabras={["quadre", "dia"]} columnas={COLS} disabled resultado={[
      { etiqueta: "quadre", correcto: true, esperado: ["creixent"], nota: null },
      { etiqueta: "dia", correcto: false, esperado: ["hiat"], nota: "La i tònica trenca la unió." }]} onSubmit={vi.fn()} initial={["creixent", "creixent"]} />);
    expect(screen.getByText("1 de 2 bien colocadas")).toBeInTheDocument();
    expect(screen.getByText("quadre ✓")).toBeInTheDocument();
    expect(screen.getByText("dia ✗")).toBeInTheDocument();
    expect(screen.getByText("La i tònica trenca la unió.")).toBeInTheDocument();
    expect(screen.getByText(/Ho vas posar a creixent|Lo pusiste en: creixent/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /columna/i })).toBeNull();
  });

  it("arrastrar_con_el_puntero_una_palabra_a_una_columna_la_coloca", async () => {
    const onSubmit = vi.fn();
    render(<Clasificar palabras={["quadre"]} columnas={COLS} disabled={false} resultado={undefined} onSubmit={onSubmit} />);
    const ficha = screen.getByRole("button", { name: "quadre" });
    const col = screen.getByRole("button", { name: /columna hiat/i }).closest("[data-col]") as HTMLElement;
    expect(col).not.toBeNull();
    document.elementFromPoint = () => col;
    fireEvent.pointerDown(ficha, { pointerId: 1, clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 80, clientY: 90 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 80, clientY: 90 });
    expect(col.textContent).toContain("quadre");
    await userEvent.click(screen.getByRole("button", { name: /comprovar|comprobar/i }));
    expect(onSubmit).toHaveBeenCalledWith(["hiat"], expect.any(Object));
  });
});
