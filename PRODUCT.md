# ProtoFoto 3D — Producto

## Qué es
Herramienta móvil de AI for Education para estudiantes de electrónica: subes la foto de un circuito de práctica y la app lo reconstruye en una protoboard 3D, calcula voltaje/corriente/potencia/ohmios con un solver físico y guía el armado paso a paso. Incluye chat sobre el propio circuito (los “qué pasa si…” se recalculan con el solver, no con el LLM).

## Usuario y escena
Estudiante con el tiempo encima, en el laboratorio o en casa, celular en una mano y componentes en la otra, con luz de salón y prisa. Nivel de experiencia puede ser cero: nunca ha armado un circuito.

## Trabajo a realizar
Dejar de depender de que el profesor vuelva a explicar el dibujo: pasar de foto borrosa a circuito armado, calculado y explicable para la práctica.

## Diferenciador y verdad técnica
- La IA (Gemini 3.5 Flash Lite) solo extrae y narra; **el solver nodal calcula**. Cada número es verificable.
- Pantalla de confirmación: el estudiante valida valores antes de energizar.
- La confianza de lectura por componente se muestra; lo dudoso se marca “Revisar”.

## Alcance honesto (MVP hackathon)
Circuitos DC resistivos y cargas LED/activas simples. Capacitores = abierto en DC; módulos digitales no se calculan por Ohm y la app lo dice en vez de inventar.

## Éxito
Un estudiante sin experiencia arma el circuito siguiendo los pasos, predice qué pasa al cambiar un valor, y puede defender su práctica—sin pedirle ayuda a nadie.
