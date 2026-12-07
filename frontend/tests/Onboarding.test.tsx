import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { Onboarding, ABRIR_GUIA } from "../src/components/Onboarding";

afterEach(() => localStorage.clear());

describe("guía de bienvenida", () => {
  it("sale_la_primera_vez_con_cuatro_pantallas_y_no_vuelve", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<Onboarding />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("1 de 4")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByText("4 de 4")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Empezar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();
    render(<Onboarding />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("se_puede_saltar_y_repetir_desde_perfil", async () => {
    const user = userEvent.setup();
    render(<Onboarding />);
    await user.click(screen.getByRole("button", { name: "Saltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => { window.dispatchEvent(new Event(ABRIR_GUIA)); });
    expect(screen.getByText("1 de 4")).toBeInTheDocument();
  });

  it("recorta_la_pantalla_alrededor_del_elemento_real_de_cada_paso", async () => {
    document.body.innerHTML = '<button class="fila-tira">fila</button>';
    const fila = document.querySelector(".fila-tira") as HTMLElement;
    fila.getBoundingClientRect = () => ({ left: 20, top: 100, width: 300, height: 60, right: 320, bottom: 160, x: 20, y: 100, toJSON() {} }) as DOMRect;
    render(<Onboarding />);
    const hueco = await screen.findByTestId("guia-hueco");
    expect(hueco).toHaveStyle({ left: "14px", top: "94px", width: "312px", height: "72px" });
    expect(screen.getByText("Una tira por subtema")).toBeInTheDocument();
    document.body.innerHTML = "";
  });

  it("el_cuarto_paso_abre_el_primer_subtema_y_señala_su_boton_de_practicar_y_al_cerrar_vuelve_al_panal", async () => {
    const user = userEvent.setup();
    document.body.innerHTML = '<button class="fila-tira">fila</button>';
    window.location.hash = "#panal";
    (document.querySelector(".fila-tira") as HTMLElement).addEventListener("click", () => {
      window.location.hash = "#subtema/s1";
      document.body.insertAdjacentHTML("beforeend", '<div class="st-practicar"><button>Practicar este subtema</button></div>');
      const b = document.querySelector(".st-practicar button") as HTMLElement;
      b.getBoundingClientRect = () => ({ left: 16, top: 700, width: 358, height: 60, right: 374, bottom: 760, x: 16, y: 700, toJSON() {} }) as DOMRect;
    });
    render(<Onboarding />);
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(window.location.hash).toBe("#subtema/s1");
    expect(await screen.findByText("Practicar")).toBeInTheDocument();
    expect(await screen.findByTestId("guia-hueco")).toHaveStyle({ top: "694px", height: "72px" });
    await user.click(screen.getByRole("button", { name: "Empezar" }));
    expect(window.location.hash).toBe("#panal");
    document.body.innerHTML = "";
  });
});
