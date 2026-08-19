# Pomodoro Timer

Una app web de temporizador Pomodoro, pulida y funcional, construida con **HTML, CSS y JavaScript vanilla** — sin frameworks, sin dependencias, sin CDN.

## Demo

Abre `index.html` directamente en el navegador, o sírvelo con cualquier servidor estático.

## Características

- **Anillo de progreso circular animado**, dibujado a mano con SVG (`<circle>` + `stroke-dasharray` / `stroke-dashoffset`), sin librerías ni imágenes.
- **3 modos configurables**: Focus (25 min), Short Break (5 min), Long Break (15 min) por defecto — todos editables desde el panel de configuración y persistidos en `localStorage`.
- **Controles**: Start / Pause / Reset, botón de "saltar fase" y cambio manual entre modos.
- **Contador diario de pomodoros** ("Pomodoros hoy: N"), persistido en `localStorage` con reset automático basado en la fecha.
- **Auto-switch opcional**: al terminar un Focus, sugiere/cambia automáticamente a un descanso (corto o largo cada 4 pomodoros); configurable con un toggle.
- **Sonido de notificación** generado con la **Web Audio API** (`OscillatorNode`), sin archivos de audio externos.
- **Notification API** del navegador: se solicita permiso solo cuando el usuario pulsa el botón "Activar notificaciones" (nunca automáticamente).
- **Título de la pestaña dinámico**: muestra el tiempo restante y el modo en tiempo real, ej. `24:59 - Focus`.
- **Conteo preciso sin drift**: el timer usa `Date.now()` como referencia (timestamp de fin calculado al iniciar) en cada tick vía `requestAnimationFrame`, en vez de solo restar con `setInterval`, evitando la deriva acumulada — incluso si la pestaña pasa a segundo plano.
- **Diseño responsive y minimalista**, mobile-first, con paleta de color que cambia sutilmente según el modo:
  - Focus → rojo/coral
  - Short Break → verde
  - Long Break → azul

## Estructura de archivos

```
app-pomodoro-timer/
├── index.html    # Estructura y marcado
├── styles.css    # Estilos, paletas por modo, responsive
├── script.js     # Lógica del timer, audio, notificaciones, persistencia
└── README.md
```

## Persistencia (localStorage)

| Clave                | Contenido                                                        |
|-----------------------|-------------------------------------------------------------------|
| `pomodoro.settings`  | Duraciones (min) de cada modo, `autoSwitch`, `sound`             |
| `pomodoro.stats`     | `{ date: 'YYYY-MM-DD', count: N }` — pomodoros completados hoy   |

## Notas técnicas

- El anillo SVG usa `stroke-dasharray` igual a la circunferencia y anima `stroke-dashoffset` proporcional al progreso transcurrido.
- El beep se genera con dos `OscillatorNode` en secuencia (envolvente con `GainNode`), sin ningún archivo `.mp3`/`.wav`.
- Las notificaciones del navegador solo se piden bajo interacción explícita del usuario (requisito de los navegadores modernos y buena práctica de UX).
- No se usa ningún framework, bundler ni CDN: solo HTML/CSS/JS plano.

## Uso

1. Ajusta las duraciones de Focus / Short Break / Long Break en el panel de configuración (ícono de engranaje).
2. Presiona **Start** para comenzar.
3. Al completar un Focus, el contador de pomodoros del día aumenta automáticamente.
4. Activa "Auto-cambiar de modo" si quieres que la app pase sola de Focus a descanso (y viceversa).
5. Activa las notificaciones del navegador para recibir un aviso incluso si cambias de pestaña.
