# ProtoFoto 3D

Foto → protoboard 3D → cálculos → preguntas. Prototipo móvil para hackathon de AI for Education.

## Qué hace
1. Subes la foto de un circuito (práctica de clase).
2. Una IA de visión (vía API en el servidor) extrae componentes y conexiones.
3. Tú confirmas/editas valores y cables.
4. Un solver eléctrico real (análisis nodal) calcula voltaje, corriente, potencia y resistencia equivalente.
5. Three.js arma la protoboard en 3D con **20 modelos procedurales** de componentes comunes y cables.
6. Puedes preguntarle al circuito: los “qué pasa si cambio R1…” se recalculan con el solver.

## Desarrollo local
```bash
npm install --include=dev
npm run dev
```
Sin clave de IA configurada, la app funciona en modo ejemplo/manual (3D y solver completos).

## Despliegue en Vercel
- Framework: Vite. Build: `npm run build`. Output: `dist`.
- Funciones de servidor en `/api` (`analyze.js`, `chat.js`).
- Variables de entorno (Settings → Environment Variables), **nunca en el código**:
  - `AI_API_KEY` — clave NVIDIA (sirve también `NVIDIA_API_KEY`)
  - `AI_BASE_URL` — `https://integrate.api.nvidia.com/v1`
  - `AI_MODEL` — `qwen/qwen4-35b-a3b` (solo texto en el plan actual)
  - `AI_FALLBACK_API_KEY` / `AI_FALLBACK_BASE_URL` / `AI_FALLBACK_MODEL` — respaldo de visión (SubQ Savant) usado automáticamente si NVIDIA no acepta la imagen

## Nota de seguridad
La clave vive solo como variable de entorno en Vercel. Si alguna vez la compartiste en un chat público, rota tu clave en el panel del proveedor.
