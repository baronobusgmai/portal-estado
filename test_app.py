"""Pruebas básicas: python3 -m unittest -v"""
import unittest
import app as portal


class PortalTests(unittest.TestCase):
    def setUp(self):
        self.c = portal.create_app().test_client()

    def test_data_valid(self):
        self.assertEqual(portal.validate(), [])

    def test_pages_and_api(self):
        self.assertEqual(self.c.get("/").status_code, 200)
        d = self.c.get("/api/nodes").get_json()
        self.assertGreater(len(d["nodes"]), 50)
        self.assertEqual(d["branches"][0]["id"], "corona")

    def test_known_holders(self):
        fg = self.c.get("/api/node/fiscalia").get_json()["holders"][0]
        self.assertEqual(fg["name"], "Teresa Peramato Martín")
        df = self.c.get("/api/node/defensor").get_json()
        self.assertTrue(df["attention"])

    def test_health_endpoint(self):
        self.assertEqual(self.c.get("/api/health").status_code, 200)

    def test_extra_and_flags(self):
        e = self.c.get("/api/extra").get_json()
        self.assertEqual(len(e["autonomias"]), 19)
        self.assertEqual(sum(p["escanos_2023"] or 0 for p in e["partidos"]), 350)
        for k in e["autonomias"]:
            self.assertEqual(self.c.get(f"/flag/{k}").mimetype, "image/svg+xml")
        self.assertIsNotNone(self.c.get("/api/node/ca-madrid").get_json()["flag"])

    def test_results_live(self):
        import app as A, json, shutil, tempfile, pathlib
        tmp = pathlib.Path(tempfile.mkdtemp()); orig = A.RESULTS_FILE
        shutil.copy(orig, tmp / "r.json"); A.RESULTS_FILE = tmp / "r.json"
        try:
            self.assertEqual(A.parse_seats("PP 137, PSOE: 121 · Vox=33 EH Bildu 6 CC 1"), {"pp": 137, "psoe": 121, "vox": 33, "bildu": 6, "cca": 1})
            r = self.c.post("/api/results", json={"escrutado": 12.5, "texto": "PP 130 PSOE 100"})
            self.assertEqual(r.status_code, 200)
            g = self.c.get("/api/results").get_json()
            self.assertEqual(g["partidos"]["pp"]["escanos"], 130); self.assertEqual(g["estado"], "provisional"); self.assertTrue(g["can_edit"])
            self.assertEqual(self.c.post("/api/results", json={"texto": "PP 300 PSOE 100"}).status_code, 400)
            self.assertEqual(self.c.post("/api/results", json={"escrutado": 150}).status_code, 400)
            self.c.post("/api/results", json={"reset": True})
            g = self.c.get("/api/results").get_json()
            self.assertEqual((g["estado"], g["partidos"]), ("sin_datos", {}))
        finally:
            A.RESULTS_FILE = orig

    def test_extract_results(self):
        import app as A
        ok = A.extract_results("<table><tr><th>Partido</th><th>Escaños 2026</th></tr><tr><td>PP</td><td>131</td></tr><tr><td>PSOE</td><td>112</td></tr><tr><td>Vox</td><td>40</td></tr></table><p>Escrutado el 45,2 %</p>")
        self.assertTrue(ok["valido"]); self.assertEqual(ok["partidos"]["pp"]["escanos"], 131); self.assertEqual(ok["escrutado"], 45.2)
        ref = A.extract_results("<ul><li>PP 137</li><li>PSOE 121</li><li>Vox 33</li></ul>")  # referencia 2023, no es resultado
        self.assertFalse(ref["valido"])
        self.assertFalse(A.extract_results("<p>nada</p>")["valido"])
        sim = A.extract_results("<table><tr><th>Partido</th><th>Escaños</th></tr><tr><td>PP</td><td>120</td></tr><tr><td>PSOE</td><td>100</td></tr><tr><td>Sumar</td><td>12</td></tr></table>")
        self.assertFalse(sim["valido"])  # sin % escrutado: parece simulador

    def test_admin_publico(self):
        import os
        os.environ["RENDER"] = "true"; os.environ["PORTAL_ADMIN_TOKEN"] = "secreto123"
        try:
            self.assertEqual(self.c.post("/api/results/probe", json={"url": "http://x"}).status_code, 403)   # loopback no vale en público
            self.assertFalse(self.c.get("/api/results").get_json()["can_edit"])
            self.assertEqual(self.c.post("/api/results/auto", json={"activo": False}, headers={"X-Admin-Token": "mal"}).status_code, 403)
            self.assertTrue(self.c.get("/api/results", headers={"X-Admin-Token": "secreto123"}).get_json()["can_edit"])
        finally:
            os.environ.pop("RENDER"); os.environ.pop("PORTAL_ADMIN_TOKEN")

    def test_404(self):
        self.assertEqual(self.c.get("/api/node/nope").status_code, 404)


if __name__ == "__main__":
    unittest.main()


def test_world(client=None):
    import app as A
    c = A.create_app().test_client()
    d = c.get("/api/world").get_json()
    assert len(d["paises"]) >= 20 and "G20" in d["orgs"]
    assert not [e for e in A.validate() if "mundo" in e]
    assert c.get("/").status_code == 200 and b"view-world" in c.get("/").data


def test_diputados():
    import app as A
    c = A.create_app().test_client()
    d = c.get("/api/diputados").get_json()
    assert len(d["diputados"]) > 300 and d["meta"]["retribuciones"]["asignacion_constitucional"] == 3366.99
    assert not [e for e in A.validate() if "diputados" in e]
    assert b"dip-t" in c.get("/").data


def test_cambios_transicion():
    import app as A
    c = A.create_app().test_client()
    d = c.get("/api/cambios").get_json()
    assert d["entries"] and d["transicion"]["gobierno_en_funciones"] and len(d["transicion"]["hitos"]) >= 6
    assert d["entries"] == sorted(d["entries"], key=lambda e: e["date"], reverse=True)
    assert not [e for e in A.validate() if "transicion" in e]


def test_historia():
    import app as A
    c = A.create_app().test_client()
    d = c.get("/api/historia").get_json()
    assert len(d["eventos"]) > 30 and any(x["id"] == "dhondt" for x in d["conceptos"])
    assert not [e for e in A.validate() if "historia" in e]


def test_legislaturas_export_import(tmp_path, monkeypatch):
    import app as A
    c = A.create_app().test_client()
    d = c.get("/api/legislaturas").get_json()
    assert [e["id"] for e in d["elecciones"][:3]] == ["2019a", "2019n", "2023"]
    for e in d["elecciones"]:
        assert sum(e["escanos"].values()) <= 350
    assert c.get("/api/export").status_code == 200  # loopback = admin en local
    assert A.seed_data() == []                      # sin PORTAL_DATA_DIR no hace nada


def test_datos():
    import app as A
    c = A.create_app().test_client()
    d = c.get("/api/datos").get_json()
    assert len(d["autonomicas"]) == 4 and d["calendario"]
    assert not [e for e in A.validate() if "datos" in e]
