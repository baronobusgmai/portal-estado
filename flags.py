"""Banderas esquemáticas (sin escudos) en SVG, generadas en código.

Sirven de respaldo cuando no hay bandera oficial descargada en static/flags/
(ver: python3 app.py fetch-flags). Son representaciones simplificadas.
"""
from __future__ import annotations

W, H = 300, 200
Y, R = "#fcdd09", "#da121a"


def _stripes(colors, weights=None, vertical=False):
    weights = weights or [1] * len(colors)
    tot, pos, out = sum(weights), 0.0, []
    for c, w in zip(colors, weights):
        size = (W if vertical else H) * w / tot
        out.append(f'<rect x="{pos:.2f}" y="0" width="{size:.2f}" height="{H}" fill="{c}"/>' if vertical
                   else f'<rect x="0" y="{pos:.2f}" width="{W}" height="{size:.2f}" fill="{c}"/>')
        pos += size
    return "".join(out)


def _bars(a, b, n=9):
    return _stripes([a if i % 2 == 0 else b for i in range(n)])


def _star(cx, cy, r, fill="#fff"):
    import math
    pts = []
    for i in range(10):
        ang = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * 0.4
        pts.append(f"{cx + rr * math.cos(ang):.1f},{cy + rr * math.sin(ang):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}"/>'


def _shield(fill="#fff", stroke="#8a8a8a"):
    return (f'<rect width="{W}" height="{H}" fill="{fill}"/>'
            f'<path d="M110 45h80v60c0 30-40 50-40 50s-40-20-40-50z" fill="none" stroke="{stroke}" stroke-width="6"/>')


FLAGS = {
    "espana": lambda: _stripes([R, Y, R], [1, 2, 1]),
    "ca-andalucia": lambda: _stripes(["#00753a", "#fff", "#00753a"]),
    "ca-aragon": lambda: _bars(Y, R),
    "ca-asturias": lambda: (f'<rect width="{W}" height="{H}" fill="#0b60ad"/>'
                            '<path d="M135 30h30v50h50v30h-50v60h-30v-60H85V80h50z" fill="#ffd100"/>'),
    "ca-baleares": lambda: (_bars(Y, R) + f'<rect width="110" height="{H*5/9:.1f}" fill="#5b2d86"/>'),
    "ca-canarias": lambda: _stripes(["#fff", "#0033a0", "#ffd100"], vertical=True),
    "ca-cantabria": lambda: _stripes(["#fff", "#d52b1e"]),
    "ca-clm": lambda: f'<rect width="{W}" height="{H}" fill="#a3152b"/>',
    "ca-cyl": lambda: ('<rect width="300" height="200" fill="#fff"/><rect width="150" height="100" fill="#b3122b"/>'
                       '<rect x="150" y="100" width="150" height="100" fill="#b3122b"/>'),
    "ca-cataluna": lambda: _bars(Y, R),
    "ca-valencia": lambda: (_bars(Y, R) + f'<rect width="80" height="{H}" fill="#1a4f9c"/>'),
    "ca-extremadura": lambda: _stripes(["#00a651", "#fff", "#111"]),
    "ca-galicia": lambda: (f'<rect width="{W}" height="{H}" fill="#fff"/>'
                           '<polygon points="0,0 60,0 300,200 240,200" fill="#1b8fd1"/>'),
    "ca-madrid": lambda: (f'<rect width="{W}" height="{H}" fill="#d9001b"/>' +
                          "".join(_star(x, y, 17) for x, y in
                                  [(75, 75), (125, 62), (175, 62), (225, 75), (100, 125), (150, 140), (200, 125)])),
    "ca-murcia": lambda: f'<rect width="{W}" height="{H}" fill="#a4162a"/>',
    "ca-navarra": lambda: (f'<rect width="{W}" height="{H}" fill="#d4202a"/>'
                           '<g stroke="#e8c33a" stroke-width="7" fill="none"><path d="M150 40v120M60 100h180M85 55l130 90M215 55L85 145"/>'
                           '<circle cx="150" cy="100" r="18"/></g>'),
    "ca-euskadi": lambda: (f'<rect width="{W}" height="{H}" fill="#d52b1e"/>'
                           f'<path d="M0 0L{W} {H}M{W} 0L0 {H}" stroke="#009b48" stroke-width="28"/>'
                           f'<path d="M150 0v{H}M0 100h{W}" stroke="#fff" stroke-width="26"/>'),
    "ca-larioja": lambda: _stripes(["#d52b1e", "#fff", "#009a44", "#ffd100"]),
    "ca-ceuta": lambda: _shield(),
    "ca-melilla": lambda: _shield(),
}


def svg(node_id: str) -> str | None:
    f = FLAGS.get(node_id)
    if not f:
        return None
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="none">'
            f'{f()}</svg>')


# Nombres probables en Wikimedia Commons (se prueban en orden)
COMMONS = {
    "espana": ["Flag_of_Spain.svg"],
    "ca-andalucia": ["Flag_of_Andalucía.svg", "Flag_of_Andalusia.svg"],
    "ca-aragon": ["Flag_of_Aragon.svg"],
    "ca-asturias": ["Flag_of_Asturias.svg"],
    "ca-baleares": ["Flag_of_the_Balearic_Islands.svg"],
    "ca-canarias": ["Flag_of_the_Canary_Islands.svg"],
    "ca-cantabria": ["Flag_of_Cantabria.svg"],
    "ca-clm": ["Flag_of_Castile-La_Mancha.svg"],
    "ca-cyl": ["Flag_of_Castile_and_León.svg", "Flag_of_Castile_and_Leon.svg"],
    "ca-cataluna": ["Flag_of_Catalonia.svg"],
    "ca-valencia": ["Flag_of_the_Land_of_Valencia_(official).svg", "Flag_of_the_Valencian_Community_(2x3).svg",
                    "Flag_of_the_Valencian_Community.svg"],
    "ca-extremadura": ["Flag_of_Extremadura_(with_coat_of_arms).svg", "Flag_of_Extremadura.svg"],
    "ca-galicia": ["Flag_of_Galicia.svg"],
    "ca-madrid": ["Flag_of_the_Community_of_Madrid.svg"],
    "ca-murcia": ["Flag_of_the_Region_of_Murcia.svg"],
    "ca-navarra": ["Flag_of_Navarre.svg"],
    "ca-euskadi": ["Flag_of_the_Basque_Country.svg"],
    "ca-larioja": ["Flag_of_La_Rioja_(with_coat_of_arms).svg", "Flag_of_La_Rioja.svg"],
    "ca-ceuta": ["Flag_of_Ceuta.svg"],
    "ca-melilla": ["Flag_of_Melilla.svg"],
}
