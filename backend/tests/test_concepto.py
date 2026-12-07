from test_api import client, loaded, paths  # noqa: F401  (fixtures compartidas)


def _responder(client, sid, elegida):
    q = client.get(f"/api/sessions/{sid}/next").json()
    client.post("/api/answers", json={"sesion_id": sid, "pregunta_id": q["pregunta_id"], "orden_opciones": q["orden"],
                                      "elegida": elegida, "confianza": "seguro", "tiempos": {"t_envio": 5.0}})
    return q


def test_concepto_sin_intentos_devuelve_ceros(client, loaded):
    h = client.get(f"/api/map/{loaded}").json()["hexes"][0]
    c = client.get(f"/api/concepto/{h['concepto_id']}").json()
    assert c["nombre"] == h["nombre"] and c["subtema_id"] == h["subtema_id"] and c["subtema"] == h["subtema"]
    assert c["percent"] == 0 and c["recientes"] == [] and c["trampas"] == [] and c["proximo_repaso"] is None


def test_concepto_desconocido_da_404(client, loaded):
    assert client.get("/api/concepto/no-existe").status_code == 404


def test_concepto_recoge_las_respuestas_y_el_repaso(client, loaded):
    hexes = client.get(f"/api/map/{loaded}").json()["hexes"]
    cid = hexes[0]["concepto_id"]
    sid = client.post("/api/sessions", json={"modo": "practica", "filtro": {"asignatura_id": loaded, "concepto_id": cid}}).json()["sesion_id"]
    q = _responder(client, sid, "a")
    assert q["concepto_id"] == cid  # la práctica de un concepto solo sirve preguntas de ese concepto
    c = client.get(f"/api/concepto/{cid}").json()
    assert c["recientes"] == [True] and c["percent"] > 0 and c["proximo_repaso"] is not None
    q2 = client.get(f"/api/sessions/{sid}/next").json()
    assert q2 is None or q2["concepto_id"] == cid
