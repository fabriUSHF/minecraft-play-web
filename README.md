# Minecraft Play Web

**Jugar ahora: https://minecraft-play-web.onrender.com** (gratis, en ordenador y móvil; si nadie la ha usado en un rato, tarda cerca de un minuto en despertar)

Plataforma de minijuegos de bloques en 3D para jugar con amigos desde el navegador, sin instalar nada. Te registras, apareces en una plaza compartida con quien esté conectado y desde ahí entráis juntos en diez minijuegos o te vas por tu cuenta a tu propio mundo de Supervivencia.

![La plaza central](docs/plaza.webp)

Todos los jugadores que ves son personas conectadas de verdad. Los únicos personajes automáticos son los guías de los portales y el tendero de Bed Wars (nombre amarillo) y los animales y monstruos de OneBlock y Supervivencia.

> Proyecto de aficionados. No es un producto oficial de Minecraft ni está asociado a Mojang o Microsoft. Texturas, skins, iconos, sonidos y música se generan por código y son originales. Quien quiera otras texturas puede cargar su propio paquete (ver abajo): se queda en su navegador y no forma parte del proyecto.

## Minijuegos

| | Jugadores | |
|---|---|---|
| Bed Wars | 2–8 | Islas, generadores, tienda, mejoras de equipo y camas |
| SkyWars | 2–8 | Cofres, puentes y borde que se cierra |
| TNT Run | 2–16 | Tres pisos que desaparecen y doble salto |
| Spleef | 2–16 | Pala, bolas de nieve y deshielo final |
| Build Battle | 2–8 | Tema, parcela, vuelo libre y votación |
| Parkour | 1–20 | Tres circuitos con cronómetro y récords |
| Murder Mystery | 3–12 | Asesino, detective e inocentes en una mansión |
| The Bridge | 2–8 | Dos equipos, cinco puntos |
| Survival Games | 2–16 | Bosque, cofres y zona |
| OneBlock | 1–4 | Seis fases, fabricación, cooperativo o competitivo |
| Supervivencia | 1 | Tu propio mundo, que se guarda en la cuenta |

**Supervivencia** genera una isla de 192×192 bloques con bosques, desierto, montañas, cuevas, minerales y una aldea abandonada. Tiene día y noche (12 minutos), hambre, aire bajo el agua, niveles de pico, mesa y horno, huerto, árboles que crecen, animales, cinco tipos de monstruo, camas para pasar la noche y 17 logros que pagan monedas una vez por cuenta. Se guarda cada minuto, al salir y al apagarse el servidor, y se detiene con el menú abierto o si se corta la conexión. Las herramientas, las armas, el arco y la armadura se gastan y se arreglan en el yunque. El agua y la lava corren, se recogen con cubos y dan obsidiana o piedra al tocarse. Con diez obsidianas y un mechero se abre un portal al Nether (128×128 bloques, con fortaleza, cofres y cuatro criaturas propias). La experiencia que dan las criaturas, las menas y el horno sirve para encantar en la mesa, con 16 encantamientos. Los mundos creados antes de esta versión siguen valiendo: reciben lapislázuli y lava bajo tierra, lejos de lo construido. Hay un mundo por cuenta: empezar otro borra el anterior, previo aviso.

Además: salas públicas con emparejamiento, salas privadas con código y enlace (`/?sala=CODIGO`), revancha en la misma sala, espectadores, reconexión, chat global, de sala, de grupo y privado, amigos, grupos, perfil con historial, clasificaciones, monedas, tienda de cosméticos y editor de personaje.

## Probarlo en tu ordenador

Hace falta [Node.js](https://nodejs.org) 22.18 o posterior.

```bash
npm install
npm run build
npm start
```

Abre <http://localhost:8080>. Sin configurar nada usa una base de datos PostgreSQL embebida en `./data`. Para que entre alguien de tu misma red, que abra `http://TU-IP-LOCAL:8080`.

Para programar, `npm run dev` recarga servidor y cliente y se abre en <http://localhost:5173>.

## En el móvil

Se abre la misma dirección, sin instalar nada. Los controles táctiles aparecen solos: palanca bajo el pulgar izquierdo, arrastrar para mirar, un toque para usar o golpear, mantener para romper, y botones de golpear, usar, agacharse y saltar. En horizontal se ve mejor. Android tiene botón de pantalla completa; en iPhone, *Compartir → Añadir a pantalla de inicio*. Los gráficos arrancan en ligero y se suben en Ajustes.

## Paquetes de texturas

En *Ajustes → Paquete de texturas* se elige un `.zip` con la estructura de Minecraft Java 1.13 o posterior (carpetas `block` e `item`). El navegador lee los bloques y objetos que conoce el juego, los reduce a 16×16 y los guarda en ese dispositivo. No se suben al servidor y los demás jugadores no los ven. Criaturas, camas, faroles y personajes conservan el dibujo propio.

No incluyas en el repositorio texturas de Mojang ni de otros autores: tienen derechos de autor.

## Publicarlo en internet gratis

GitHub Pages no sirve: solo entrega archivos y este juego necesita un servidor con WebSockets y base de datos. La combinación gratuita preparada es **Neon** (base de datos) y **Render** (servidor). No piden instalar nada.

1. Crea una cuenta en [Neon](https://neon.com), crea un proyecto en **AWS US East 1 (N. Virginia)**, la zona donde `render.yaml` pone el servidor, pulsa **Connect** y copia la cadena de conexión (empieza por `postgresql://`). Si prefieres otra zona, cambia también `region` en `render.yaml`.
2. Pulsa el botón, entra en Render con tu cuenta de GitHub y pega esa cadena cuando te pida `DATABASE_URL`:

   [![Desplegar en Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/fabriUSHF/minecraft-play-web)

3. Cuando termine tendrás una dirección `https://….onrender.com`. Ese es el enlace que se comparte.

El botón despliega la rama principal del repositorio, así que el código tiene que estar en `main`.

Límites del plan gratuito de Render: el servidor se duerme tras 15 minutos sin nadie y la primera visita después tarda cerca de un minuto. Mientras haya alguien jugando no se duerme. Al dormirse o desplegarse se pierden las partidas en curso, pero no las cuentas, las estadísticas ni los mundos de Supervivencia, que están en Neon. No uses el PostgreSQL gratuito de Render para esto: caduca a los 30 días.

También hay un `Dockerfile` para cualquier otro alojamiento. Las variables están explicadas en [.env.example](.env.example). En producción las cookies exigen HTTPS.

## Cómo está hecho

Un único proceso de Node sirve la web, la API REST y los WebSockets.

```
shared/        lo que comparten cliente y servidor
  physics.ts     movimiento y colisiones (el mismo código a ambos lados)
  protocol.ts    mensajes; posiciones en binario, 13 bytes por entidad
  blocks, items  catálogo de bloques, objetos y recetas
  maps/          generadores de la plaza, los diez mapas y el mundo de Supervivencia
server/
  room.ts        motor de sala: ciclo de partida, validación, combate, inventario
  games/         reglas de cada minijuego, una clase por modo
  hub.ts         presencia, emparejamiento, salas, chat, grupos y amigos
  accounts.ts    registro, sesiones, tienda, estadísticas
  http.ts, db.ts, limits.ts
client/src/
  engine/        render (three.js): mallado, luz, texturas, personajes, partículas
  game/          predicción local, interpolación y controles de teclado y ratón
  ui/            HUD, ventanas, pantalla de entrada y mando táctil
  audio/         efectos y música sintetizados
```

**Servidor autoritativo.** El cliente propone y el servidor decide: velocidad, altura de salto, vuelo, colisiones, alcance y ritmo de golpes, bloques, inventario, compras y puntuación. Si algo no cuadra, corrige al jugador. Los premios se guardan en una transacción con clave única por partida y jugador, así que no se pueden cobrar dos veces. Contraseñas con scrypt, sesiones en cookie `HttpOnly`, comprobación de origen y límites por IP y por cuenta.

**Añadir un minijuego.** Tres pasos: su ficha en `shared/modes.ts`, un generador en `shared/maps/` y una clase que extienda `Room` en `server/games/`, registrada en `server/games/index.ts`. El selector, las salas, el portal de la plaza, las estadísticas y las clasificaciones salen de ahí. `npm run thumbs` hace la foto del mapa.

## Pruebas

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run test:movil
```

```bash
npm run test:supervivencia
```

La primera usa clientes automáticos que hablan el protocolo real y juegan a todos los modos, además de intentar hacer trampas. La segunda abre tres navegadores (necesita [Playwright](https://playwright.dev) y `npm run build`) y recorre registro, plaza, chat, amistad, invitación, partida, resultado, reconexión y un rato de Supervivencia. La tercera repite lo esencial en dos móviles emulados, solo con toques. La cuarta prueba en un navegador el cubo, el desgaste, la mesa de encantamientos, el yunque y el portal. `node tests/load.ts` mide la carga contra un servidor en marcha.

## Lo que todavía no hay

- **Recuperar la contraseña.** No se pide correo, así que quien la olvide pierde la cuenta.
- **Moderación.** El chat limita la velocidad, las repeticiones y los caracteres de control, pero no filtra insultos ni hay forma de silenciar o denunciar.
- **Islas de OneBlock guardadas.** Cada partida empieza de cero. Solo se guarda el mundo de Supervivencia.
- **Supervivencia completa.** No hay pociones, comercio, redstone ni el End. El fuego no se propaga, no se nada con barca, la experiencia se suma sola en lugar de caer en orbes, hay una sola pieza de armadura en vez de cuatro y lo que quede tirado en el suelo se pierde al salir o al cruzar un portal.
- **Varios servidores a la vez.** Las salas viven en la memoria de un proceso. Para crecer más allá habría que repartirlas.
