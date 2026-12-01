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

## Vistas del portal

Instituciones (árbol + fichas) · **Mapa de autonomías** (cartograma con banderas y partido de cada presidente) ·
**Congreso y partidos** (hemiciclo, partidos con enlaces) · **Enlaces** (directorio buscable) · **Infografías**.
Botón «Tema» para alternar entre la consola CSI (por defecto) y el tema clásico claro. Datos nuevos: `data/autonomias.json`, `data/partidos.json`, `data/enlaces.json`.

```bash
python3 app.py fetch-flags                        # descarga banderas oficiales (Wikimedia Commons) a static/flags/
python3 app.py seats --year 2026 pp=135 psoe=120  # escaños del Congreso tras el escrutinio (ids en data/partidos.json)
```
Sin `fetch-flags` se usan banderas esquemáticas sin escudo (generadas en `flags.py`).
Escaños 2023, partidos del presidente de cada autonomía y enlaces nuevos están escritos de memoria: **verifícalos**
con `python3 app.py check-links` y las fuentes oficiales.

## Elecciones en directo (pestaña «Elecciones 29-N»)

Hemiciclo, variación frente a 2023, % de voto, escrutado/participación, cuenta atrás y simulador de mayorías. Se refresca solo cada 15 s.
No hay API oficial documentada, así que los datos se cargan de tres formas (todas actualizan el portal sin reiniciar):

```bash
# 1) Formulario: pestaña «Elecciones 29-N» → «Modo escrutinio» (solo desde este ordenador)
# 2) Terminal:
python3 app.py results --escrutado 45.2 --participacion 61 --fuente "29neleccionesgenerales.es" pp=130 psoe=118 vox=30 sumar=25
# 3) Pegar el texto de la web oficial en el formulario: «PP 130, PSOE 118, Vox 30…»
python3 app.py results --estado definitivo     # al terminar el escrutinio
```
**Actualización automática desde una web no oficial:** en «Modo escrutinio» → «Actualización automática»: elige fuente,
pulsa **Probar ahora** (muestra qué extrae sin guardar) y marca **Activar**. Lee la web cada 2 min (mín. 60 s) mientras el portal esté en marcha.
Salvaguardas: descarta lecturas con menos de 3 partidos, con más de 350 escaños o idénticas a la referencia 2023; marca los datos como
«AUTO · no oficial»; se pausa si guardas cifras a mano o si el estado es «definitivo». Si la web cambia su formato, usa «Probar ahora»
y pásame el resultado para ajustar el extractor (`extract_results` en app.py).

Los datos van a `data/resultados.json` (con copia de seguridad y registro en «Cambios recientes»).
La escritura solo se admite desde 127.0.0.1.

## Despliegue público (Render u otro)

En un servidor público el formulario y el modo automático **no** se aceptan desde «localhost»: hace falta una clave.
Variables de entorno del servicio:

| Variable | Para qué |
|---|---|
| `PORTAL_ADMIN_TOKEN` | Clave de administrador (elige una larga). Se introduce en el enlace «acceso admin» del pie. |
| `PORTAL_AUTO_URL` | Activa la lectura automática al arrancar, p. ej. `https://eleccionesenespana.es/resultados/` |
| `PORTAL_AUTO_INTERVAL` | Segundos entre lecturas (mín. 60, por defecto 120) |
| `PORTAL_PUBLIC=1` | Fuerza modo público (Render ya lo activa con `RENDER`) |

Si usas gunicorn: `gunicorn "app:create_app()" --workers 1 --threads 4` (un solo worker, para no duplicar la lectura).
El disco de Render gratuito es efímero y el servicio se duerme: los datos se **reconstruyen desde la web al arrancar**,
pero lo que guardes a mano se pierde al reiniciar. Para cambios permanentes (titulares, etc.) edita `data/*.json` y haz `git push`.

## Actualización automática y en lote

```bash
python3 app.py install-timer          # portal siempre activo + refresco diario a las 08:00 (systemd --user)
python3 app.py install-timer --hour 07 --port 5000
python3 app.py refresh                # lo que hace el refresco: valida datos + comprueba enlaces + data/health.json
python3 app.py apply cambios.json     # varios cambios de titulares de una vez (ver cambios.ejemplo.json)
systemctl --user list-timers          # ver cuándo se ejecuta
journalctl --user -u portal-estado-refresh   # ver el resultado de cada ejecución
```

El refresco diario **no inventa ni descarga nombres de cargos**: comprueba que los datos son válidos y que los
enlaces oficiales siguen vivos, y lo muestra en el pie del portal. Los cambios de titulares se aplican con
`set` / `apply` a partir de fuentes oficiales (BOE, La Moncloa…).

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

## Mundo
Pestaña «Mundo»: 27 países/potencias (`data/mundo.json`, API `/api/world`) con filtros por organización (ONU-P5, G7, G20, OTAN, BRICS, UE, nuclear) y región, buscador, matriz países×organizaciones y ficha flotante. Banderas desde flagcdn.com (si no cargan, se muestra el código ISO). Los cargos son de Wikipedia/prensa a 29-nov-2026: verificar los marcados con ⚠.

## Diputados y retribuciones (historial)
`data/diputados.json` (API `/api/diputados`): 351 nombres de la lista de agencias del 30-nov-2026 (PROVISIONAL, con desajustes señalados) y las cuantías 2026 de congreso.es. Cada diputado tiene un `historial` de eventos con sueldo. Registrar cambios:
```
python3 app.py dip baja "Nombre" --detalle "Nombrado ministro"
python3 app.py dip cargo "Nombre" --cargo vicepresidente        # presidente|vicepresidente|secretario|portavoz|portavoz_adjunto|presidente_comision...
python3 app.py dip alta "Nuevo Nombre" --circ Madrid --grupo pp --detalle "Sustituye a X"
python3 app.py dip grupo "Nombre" --grupo fa
```

## Transición de Gobierno y cambios
Pestaña «Cambios y transición»: línea de hitos (`data/transicion.json`) e historial de `changelog.json` con buscador. Mientras `gobierno_en_funciones` sea true, la pestaña Instituciones muestra un aviso. Actualizar:
```
python3 app.py hito constitucion --fecha 2026-12-17 --detalle "Mesa: …"
python3 app.py hito en-funciones --estado hecho --fecha 2026-12-20   # fin del Gobierno en funciones
```

## Historia y conceptos
Pestaña «Historia y conceptos» (`data/historia.json`, API `/api/historia`): cronología 1812-2026 por épocas, con buscador y chips ⓘ que abren la explicación de cada concepto; glosario de 31 conceptos (D'Hondt, investidura, moción de censura, art. 155…) y calculadora D'Hondt interactiva. Texto redactado por IA a partir de conocimiento general: contrastar fechas antes de publicar.

## Persistencia de datos en Render
Por defecto el disco de Render es efímero. Opciones:
1. **Disco persistente** (plan de pago): crea un Disk montado en `/var/data` y define `PORTAL_DATA_DIR=/var/data`. Al arrancar se copian los JSON que falten desde el repo; los cambios del panel admin se conservan. `python3 app.py reseed [--only fichero.json]` restaura desde la semilla.
2. **Sin disco**: edita con la CLI en local y haz `git push`. Si has editado en la web, descarga una copia con `GET /api/export` (cabecera `X-Admin-Token`) y súbela al repo.

## Lista oficial de diputados
`python3 app.py dip-check` cuadra la lista con los escaños de `resultados.json`. Cuando haya lista oficial en CSV (`nombre;circ;grupo;marca`): `python3 app.py dip-import lista.csv` (conserva el historial de quien ya estaba).

## Otras utilidades
Comparador de legislaturas y simulador de mayorías (pestaña Congreso), buscador global (`/` o botón «Buscar»), botón «Imprimir» (hoja de estilos de impresión), aviso de novedades en «Cambios y transición», revisión semanal de enlaces (`.github/workflows/links.yml`).

## Datos clave
Pestaña «Datos clave» (`data/datos.json`, API `/api/datos`): calendario previsto hacia el nuevo Gobierno (fechas de prensa del 30-nov, no oficiales), elecciones autonómicas 2025-26 (Extremadura, Aragón, Castilla y León, Andalucía) con fuentes enlazadas, cuentas públicas (previsiones de nov-2025) y el Estado en cifras. Los hitos de `transicion.json` se han rellenado con esas fechas previstas.
