# NOCTURNA — Reserva de mesas (solo frontend)

App estática de reservas con mapa SVG interactivo. Sin backend ni base de datos: el estado (holds y reservas) vive en `localStorage` del navegador.

## Cómo abrirla

Necesitas un servidor estático (los módulos ES no cargan bien con `file://`).

### Opción rápida (Python)

```powershell
cd C:\Users\USUARIO\Desktop\Discoteca
python -m http.server 8080
```

Abre [http://localhost:8080](http://localhost:8080).

### Opción Node

```powershell
npx --yes serve -l 8080
```

## Uso

1. Toca una zona del mapa (VIP, Pista o Barra).
2. Elige una mesa disponible → **Reservar mesa** (bloqueo 10 min).
3. Completa el formulario y confirma.
4. Las reservas y estados se guardan en el navegador.

Para reiniciar el demo en la consola del navegador:

```js
localStorage.removeItem("nocturna_state_v1");
location.reload();
```

## Estructura

```
index.html
static/css/app.css
static/js/data.js   # zonas, mesas, paquetes + store local
static/js/map.js    # UI del mapa y checkout
```
