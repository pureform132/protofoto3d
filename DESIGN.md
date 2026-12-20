# ProtoFoto 3D — Sistema visual

Manual de laboratorio impreso que cobra vida: papel con rejilla de puntos, tinta
azul-marino, naranja de taller como único acento cálido y un viewport 3D azul
instrumento. Nada de cristal oscuro con neón ni degradados de texto.

## Tokens
- `--paper #f7f6f1` fondo papel con puntos de rejilla (22px)
- `--surface #ffffff` tarjetas y controles
- `--ink #17263f` tinta: bordes, texto, barra inferior, viewport
- `--accent #c8520c` acción primaria (contraste con blanco ≥4.5:1)
- `--accent-bright #f97316` detalles y foco cálido
- `--teal #0f766e` información, éxito y estados seguros
- `--amber #d97706` avisos; `--red #b91c1c` peligro/errores

## Tipografía
- Rótulos y titulares: **Barlow Condensed** 600/700, mayúsculas, tracking .03–.04em.
- Texto: **Barlow** 400–800. Números tabulares en estadísticas.
- Mono solo para valores/nodos cuando aportan (pines `U1.5V`).

## Componentes
- Tarjeta: superficie blanca, borde 1.5px tinta, radio 16px, sombra suave con offset y blur.
- Listas internas como filas con reglas (nada de tarjetas dentro de tarjetas):
  componentes editables, cálculos y pasos separados por líneas; la selección se
  marca con contorno ámbar completo + tinte cálido.
- Botón primario: naranja de taller, borde tinta 2px, texto blanco 800, ≥56px de alto.
- Marca: rayo en cuadrado de tinta + franja de bandas de resistor
  (#b91c1c/#ea580c/#facc15/#92400e) como lenguaje propio del tema.
- Barra inferior móvil de tinta con iconos Lucide; texto activo ámbar.

## 3D (Three.js)
- Protoboard con rejilla 1:1 (unidades = agujeros): columnas 1–31, filas a–j,
  rieles +/−, relieve instanciado de agujeros.
- Patas de cada modelo alineadas a la rejilla; aro ámbar + haz marcan el pin exacto.
- Lo que emite luz brilla de verdad: LED/display con emisivo pulsante y halo aditivo;
  cables energizados con flujo pulsante; resistencias sobrecargadas se calientan.

## Movimiento
Un solo lenguaje: pulso de energía (LED, halo, flujo, calor) y el tour guiado
“Armar conmigo”, que avanza paso a paso resaltando en el 3D. Nada de entradas
escalonadas por sección; el contenido es visible por defecto.

## Accesibilidad y móvil
- Modo letra grande (botón A+) que escala texto y controles.
- Objetivos táctiles ≥44px; foco visible ámbar de 3px; selección de texto temática.
- Primer pantallazo móvil: titular, foto y botón primario visibles sin scroll.
- Lenguaje llano pensado para quien nunca armó un circuito («Empuja las patitas…»).

## Breakpoints
- <640px: una columna, chips en fila deslizable, nav inferior.
- 640–1023px: estadísticas en 4 columnas, escena más alta.
- ≥1024px: tarea a la izquierda (470px), protoboard fija a la derecha.
