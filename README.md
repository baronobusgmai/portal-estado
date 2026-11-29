# Portal institucional del Estado español

Portal local, sobrio y escalable, para explorar la estructura del Estado español:
Corona, poderes, órganos constitucionales, territorio, Fuerzas Armadas y seguridad.
Cada institución tiene su ficha con titulares (con historial), descripción y enlaces oficiales.

Toda la información vive en `data/*.json`: **para actualizar el portal no hay que tocar código.**

## Instalación (Debian trixie)

```bash
sudo apt install python3-flask        # opción recomendada, sin entorno virtual
# o bien:
sudo apt install python3-venv && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
```

## Uso

```bash
python3 app.py serve                  # http://127.0.0.1:5000  (--port, --host, --debug)
```

Interacción: búsqueda instantánea (`/` para enfocar), filtro «Requiere atención»
(cargos en funciones o vacantes), expandir/contraer, ficha lateral con enlaces,
navegación por la ruta (migas de pan) y enlaces directos (`/#defensor`). `Esc` cierra la ficha.

## Actualizar cargos (por ejemplo, tras las elecciones)

```bash
python3 app.py list                                  # ver ids y titulares
python3 app.py list --branch ejecutivo

# cambio de titular: guarda al anterior en el historial y anota el cambio
python3 app.py set m-hacienda --name "Nombre Apellido" --since 2026-12-20
python3 app.py set gobierno --name "Nombre Apellido" --since 2027-01-10
python3 app.py set tc --role Vicepresidenta --name "..." --since 2026-12-21

# estados: titular (por defecto) | en_funciones | vacante
python3 app.py set gobierno --name "Pedro Sánchez Pérez-Castejón" --status en_funciones --since 2026-11-30
python3 app.py vacate m-interior --date 2026-12-22

python3 app.py validate                               # integridad de los datos
python3 app.py check-links                            # comprueba los enlaces (necesita red)
```

Cada escritura crea una copia en `data/backups/` y añade una línea a `data/changelog.json`
(visible en «Cambios recientes»). Los cambios se ven al recargar la página, sin reiniciar.

## Estructura

```
app.py                 servidor Flask + comandos
data/institutions.json árbol de instituciones (id, parent, branch, holders, links)
data/changelog.json    registro de cambios y fecha de revisión
templates/ static/     interfaz (HTML, CSS y JS sin dependencias externas)
```

### Añadir una institución

Añade un objeto a `data/institutions.json`:

```json
{"id": "mi-nodo", "name": "Nombre", "branch": "otros", "parent": "corona",
 "summary": "Descripción breve.", "order": 100,
 "holders": [{"role": "Presidente", "name": "Nombre", "since": "2026-12-01",
              "until": null, "status": "titular", "note": "", "history": []}],
 "links": [{"label": "Web oficial", "url": "https://..."}], "tags": []}
```

Ramas disponibles: `corona, legislativo, ejecutivo, judicial, constitucional, otros, territorial, militar, seguridad, electoral`
(se definen en `BRANCHES`, en `app.py`). `parent` enlaza el nodo con su institución superior.

## Notas

- Datos contrastados el 29-11-2026 con fuentes oficiales (La Moncloa, Defensor del Pueblo, Tribunal de Cuentas, EMAD, BOE…).
- Los enlaces no se verificaron en vivo al crear el proyecto: ejecuta `python3 app.py check-links`.
- Es una guía institucional, no una fuente oficial. Los resultados electorales no se almacenan aquí; enlaza a las fuentes oficiales.
- Ideas de crecimiento: SQLite en lugar de JSON, autenticación para edición web, vista de grafo, histórico por legislatura, exportación a PDF/PNG.
