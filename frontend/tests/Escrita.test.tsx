import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AnswerResult, Question } from "../src/api";
import { Practice, type PracticeClient } from "../src/components/Practice";

const Q: Question = {
  pregunta_id: "p1", concepto_id: "c1", subtema_id: "s1", tipo: "escrita", campos: ["Gerundi", "Participi"],
  enunciado: "Escriu el gerundi i el participi del verb «admetre».", opciones: [], orden: [], dificultad: 3,
  ayuda_larga: "Regla general", fuente_id: "f1", fuente_pagina: 6, fuente_cara: 10,
};
const KO: AnswerResult = {
  correcta: false, opcion_correcta: "a", trampa: null, explicacion: "Explicació", trampas: {}, fuente_id: "f1",
  fuente_pagina: 6, fuente_cara: 10, percent: 10,
  campos: [{ etiqueta: "Gerundi", correcto: true, esperado: ["admetent"], nota: null },
           { etiqueta: "Participi", correcto: false, esperado: ["admès"], nota: "Compte: el participi no és «admetut»." }],
};

function setup(result: AnswerResult = KO) {
  const client = {
    nextQuestion: vi.fn().mockResolvedValueOnce(Q).mockResolvedValue(null),
    answer: vi.fn().mockResolvedValue(result), reportQuestion: vi.fn(),
  } satisfies PracticeClient;
  render(<Practice sesionId="s1" client={client} />);
  return { client, user: userEvent.setup() };
}

describe("pregunta escrita", () => {
  it("envia_un_texto_por_hueco_y_Enter_pasa_al_siguiente", async () => {
    const { client, user } = setup();
    const gerundi = await screen.findByLabelText("Gerundi");
    await user.type(gerundi, "admetent{Enter}");
    expect(screen.getByLabelText("Participi")).toHaveFocus();
    await user.type(screen.getByLabelText("Participi"), "admè");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    expect(client.answer).toHaveBeenCalledWith(expect.objectContaining({ respuestas: ["admetent", "admè"], elegida: "a" }));
  });

  it("captura_teclas_borrados_y_tiempo_de_escritura_en_los_tiempos", async () => {
    const { client, user } = setup();
    await user.type(await screen.findByLabelText("Gerundi"), "admx{Backspace}etent{Enter}");
    await user.type(screen.getByLabelText("Participi"), "admès");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    const t = client.answer.mock.calls[0][0].tiempos;
    expect(t.n_borrados, `tiempos enviados: ${JSON.stringify(t)}`).toBe(1);
    expect(t.n_teclas).toBeGreaterThanOrEqual(15);
    expect(t.t_escritura).toBeGreaterThanOrEqual(0);
  });

  it("no_envia_con_un_hueco_vacio", async () => {
    const { client, user } = setup();
    await user.type(await screen.findByLabelText("Gerundi"), "admetent");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    expect(client.answer).not.toHaveBeenCalled();
  });

  it("al_fallar_muestra_la_forma_correcta_y_la_pista_y_no_avanza_sola", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = setup();
    await user.type(await screen.findByLabelText("Gerundi"), "admetent");
    await user.type(screen.getByLabelText("Participi"), "admetut");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    expect(await screen.findByLabelText(/lo correcto es admès/)).toBeInTheDocument();
    expect(screen.getByText(/no és «admetut»/)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(5000);
    expect(screen.getByLabelText(/lo correcto es admès/), "sigue en la misma pregunta hasta pulsar «Siguiente»").toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe("pregunta escrita: corrección letra a letra", () => {
  it("al_fallar_marca_donde_esta_la_diferencia_en_cada_hueco_fallado", async () => {
    const { user } = setup();
    await user.type(await screen.findByLabelText("Gerundi"), "admetent");
    await user.type(screen.getByLabelText("Participi"), "admes");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    const dif = await screen.findByLabelText(/Escribiste admes, lo correcto es admès/);
    expect(dif).toBeInTheDocument();
    expect(screen.queryByLabelText(/Escribiste admetent/)).toBeNull(); // el hueco acertado no lleva diferencia
  });
});

describe("pregunta escrita: corrección activa", () => {
  async function fallar(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText("Gerundi"), "admetent");
    await user.type(screen.getByLabelText("Participi"), "admetut");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    await screen.findByLabelText(/Escribiste admetut, lo correcto es admès/);
  }

  it("no_deja_seguir_hasta_escribir_bien_lo_fallado_y_solo_pide_los_huecos_fallados", async () => {
    const { user } = setup();
    await fallar(user);
    const siguiente = screen.getByRole("button", { name: "Siguiente" });
    expect(siguiente).toBeDisabled();
    expect(screen.getAllByLabelText("Escríbela bien")).toHaveLength(1); // el gerundi estaba bien
    await user.type(screen.getByLabelText("Escríbela bien"), "admes"); // sin acento: no vale
    expect(siguiente).toBeDisabled();
    await user.clear(screen.getByLabelText("Escríbela bien"));
    await user.type(screen.getByLabelText("Escríbela bien"), "admès");
    expect(siguiente).toBeEnabled();
  });

  it("siempre_hay_una_salida_para_no_atascarse", async () => {
    const { user } = setup();
    await fallar(user);
    await user.click(screen.getByRole("button", { name: "Seguir sin copiarla" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Seguir sin copiarla" })).toBeNull()); // pasa solo a la siguiente
  });

  it("una_repeticion_de_una_pregunta_fallada_lleva_la_etiqueta_de_repaso", async () => {
    const client = {
      nextQuestion: vi.fn().mockResolvedValueOnce({ ...Q, reintento: true }).mockResolvedValue(null),
      answer: vi.fn().mockResolvedValue(KO), reportQuestion: vi.fn(),
    } satisfies PracticeClient;
    render(<Practice sesionId="s1" client={client} />);
    expect(await screen.findByText(/Repaso: la fallaste hace un momento/)).toBeInTheDocument();
  });
});

describe("pregunta escrita: hueco dentro de la palabra", () => {
  const QH: Question = { ...Q, campos: ["Vocal"], enunciado: "Escriu la vocal que falta: «pàgin_s»." };
  const KOH: AnswerResult = {
    correcta: false, opcion_correcta: "a", trampa: null, explicacion: "Explicació", trampas: {}, fuente_id: "f1",
    fuente_pagina: 6, fuente_cara: 10, percent: 10,
    campos: [{ etiqueta: "Vocal", correcto: false, esperado: ["e"], nota: "La penúltima lletra àtona és sempre una e." }],
  };
  function setupH() {
    const client = { nextQuestion: vi.fn().mockResolvedValueOnce(QH).mockResolvedValue(null), answer: vi.fn().mockResolvedValue(KOH), reportQuestion: vi.fn() } satisfies PracticeClient;
    render(<Practice sesionId="s1" client={client} />);
    return { client, user: userEvent.setup() };
  }

  it("el_titulo_no_repite_la_palabra_y_el_campo_va_dentro_de_ella", async () => {
    setupH();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^Escriu la vocal que falta$/);
    const campo = screen.getByLabelText("Vocal");
    expect(campo.parentElement).toHaveTextContent("pàgin");
    expect(campo.parentElement).toHaveTextContent("s");
  });

  it("al_fallar_muestra_la_palabra_entera_escrita_y_la_correcta", async () => {
    const { client, user } = setupH();
    await user.type(await screen.findByLabelText("Vocal"), "a");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    const dif = await screen.findByLabelText(/Escribiste pàginas, lo correcto es pàgines/);
    expect(dif).toBeInTheDocument();
    expect(client.answer).toHaveBeenCalledWith(expect.objectContaining({ respuestas: ["a"] }));
  });
});

describe("pregunta escrita: Troba l'error", () => {
  const QE: Question = { ...Q, campos: ["Error", "Correcció"], enunciado: "Troba l'error i corregeix-lo: «La nena va mostrar una somriure tímid.»" };
  function setupE() {
    const OK: AnswerResult = { ...KO, correcta: true, campos: [{ etiqueta: "Error", correcto: true, esperado: ["una"], nota: null }, { etiqueta: "Correcció", correcto: true, esperado: ["un"], nota: null }] };
    const client = { nextQuestion: vi.fn().mockResolvedValueOnce(QE).mockResolvedValue(null), answer: vi.fn().mockResolvedValue(OK), reportQuestion: vi.fn() } satisfies PracticeClient;
    render(<Practice sesionId="s1" client={client} />);
    return { client, user: userEvent.setup() };
  }

  it("la_frase_sale_en_palabras_tocables_y_el_titulo_no_la_repite", async () => {
    setupE();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/^Troba l'error i corregeix-lo$/);
    expect(screen.getByRole("button", { name: "mostrar" })).toBeInTheDocument();
  });

  it("tocar_una_palabra_rellena_el_hueco_Error_y_se_envia", async () => {
    const { client, user } = setupE();
    await user.click(await screen.findByRole("button", { name: "una" }));
    expect(screen.getByLabelText("Error")).toHaveValue("una");
    await user.type(screen.getByLabelText("Correcció"), "un");
    await user.click(screen.getByRole("button", { name: "Comprobar" }));
    expect(client.answer).toHaveBeenCalledWith(expect.objectContaining({ respuestas: ["una", "un"] }));
  });

  it("tocar_dos_palabras_seguidas_las_junta_y_tocar_la_misma_deselecciona", async () => {
    const { user } = setupE();
    await user.click(await screen.findByRole("button", { name: "mostrar" }));
    await user.click(screen.getByRole("button", { name: "una" }));
    expect(screen.getByLabelText("Error")).toHaveValue("mostrar una");
    await user.click(screen.getByRole("button", { name: "una" }));
    expect(screen.getByLabelText("Error")).toHaveValue("mostrar");
  });
});
