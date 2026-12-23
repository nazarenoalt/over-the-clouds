# over-the-clouds

## Aguacielo

Un viaje de unos 20 minutos, en primera persona y para auriculares. No tiene textos ni voces: se entiende mirando,
escuchando y haciendo.

## Jugar

Abrí **`juego/aguacielo.html`** con doble clic. Es un solo archivo y funciona sin internet.

Conviene usar auriculares y pantalla completa (tecla F). El rombo grande del menú empieza el viaje; los rombos chicos de
abajo empiezan desde cualquier escena.

| Qué | Teclado y mouse | Celular |
|---|---|---|
| Mirar | Mouse | Arrastrar en la mitad derecha |
| Caminar | W A S D o flechas | Arrastrar en la mitad izquierda |
| Correr | Shift | Empujar lejos el círculo |
| Saltar | Espacio | Botón |
| Tocar | E, Enter o clic | Botón |
| Cerrar los ojos | Q, C o clic derecho (mantener) | Botón (mantener) |
| Pantalla completa | F | Botón del menú |
| Pausa y ajustes | Esc | Botón |

**Ajustes:** intensidad (cuánto se deforma el mundo), cámara (cuánto se mueve la vista), sensibilidad, volumen y
**calma**, un modo con menos estímulos. Si el sistema ya pide menos movimiento, la calma viene prendida.

El dibujo se adapta solo a la computadora: si va lento, baja el detalle de a poco; si sobra, lo sube.

## Correr el código

Hace falta [Node](https://nodejs.org) 22 o más nuevo.

```bash
npm install
```

```bash
npm run dev
```

El segundo comando muestra una dirección para abrir en el navegador. Para armar otra vez el archivo único:

```bash
npm run build
```

Deja el juego en `juego/aguacielo.html` y avisa si algo dependiera de internet.

## Probarlo

```bash
npm test
```

Juega partidas enteras solas, sin dibujar ni sonar: una por cada final, una que no toca nada y muchas al azar. Falla si
alguien puede quedar trabado.

Las otras herramientas abren un navegador de verdad, así que necesitan Playwright (`npm install --no-save playwright` y
`npx playwright install chromium`) y que antes se haya hecho `npm run build`:

| Comando | Qué hace |
|---|---|
| `npm run fotos` | Juega el cuento y saca una foto de cada momento, en `dist-fotos/` |
| `npm run destellos` | Mide, cuadro por cuadro, si algún momento parpadea |
| `npm run sonido` | Graba lo que se oiría en cada escena, en `dist-sonido/` |

## Cómo está armado

| Carpeta | Qué hay |
|---|---|
| `src/sim` | La historia: qué pasa y cuándo. No dibuja ni suena |
| `src/view` | El dibujo: sigue a la historia. Todo está hecho con código, sin modelos ni imágenes |
| `src/audio` | El sonido en 3D y la música, que se compone mientras se juega. No hay grabaciones |
| `test` | Los jugadores automáticos y las pruebas |
| `tools` | Las herramientas de arriba |
| `docs/HISTORIA.md` | La historia completa y la tabla de qué cuenta cada cosa. **Cuenta el final** |
