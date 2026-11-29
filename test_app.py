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

    def test_404(self):
        self.assertEqual(self.c.get("/api/node/nope").status_code, 404)


if __name__ == "__main__":
    unittest.main()
