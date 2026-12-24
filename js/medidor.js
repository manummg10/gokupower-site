// Mediciones contra los servidores públicos de Cloudflare (speed.cloudflare.com),
// que permiten peticiones desde cualquier web (CORS abierto).

const BASE = 'https://speed.cloudflare.com';
const DURACION_FASE = 8000; // ms por fase (bajada o subida)
const MAX_BAJADA = 120e6; // bytes como mucho en la bajada
const MAX_SUBIDA = 40e6; // bytes como mucho en la subida

const mbps = (bytes, ms) => (bytes * 8) / (ms / 1000) / 1e6;

function mediana(lista) {
  const o = [...lista].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

function percentil(lista, p) {
  const o = [...lista].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor(p * o.length))];
}

const urlBajada = (bytes) => `${BASE}/__down?bytes=${bytes}&r=${Math.random().toString(36).slice(2)}`;

// Tiempo que el servidor dedica a la petición (no es red): se descuenta del ping
function tiempoServidor(r) {
  const cabecera = r.headers.get('server-timing') || '';
  return [...cabecera.matchAll(/cfSpeed\w+;dur=([\d.]+)/g)].reduce((s, x) => s + Number(x[1]), 0);
}

async function servidorCercano(senal) {
  try {
    const texto = await (await fetch(`${BASE}/cdn-cgi/trace`, { signal: senal, cache: 'no-store' })).text();
    const datos = Object.fromEntries(texto.trim().split('\n').map((l) => l.split('=')));
    return { colo: datos.colo, pais: datos.loc };
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return null;
  }
}

export async function medirLatencia({ senal, alAvanzar }) {
  const servidor = await servidorCercano(senal);
  const tiempos = [];
  for (let i = 0; i < 16; i++) {
    const t0 = performance.now();
    const r = await fetch(urlBajada(0), { signal: senal, cache: 'no-store' });
    await r.arrayBuffer();
    const t = Math.max(1, performance.now() - t0 - tiempoServidor(r));
    if (i < 2) continue; // las primeras abren la conexión y no cuentan
    tiempos.push(t);
    alAvanzar?.((i - 1) / 14, t);
  }
  const ping = mediana(tiempos);
  const saltos = tiempos.slice(1).map((t, i) => Math.abs(t - tiempos[i]));
  return { ping, jitter: mediana(saltos), servidor };
}

export async function medirBajada({ senal, alAvanzar }) {
  const tamanos = [1e5, 1e6, 1e7, 2.5e7];
  const inicio = performance.now();
  const muestras = [];
  let total = 0;
  let paso = 0;
  // Ventana de 1 s para la velocidad en directo
  const ventana = [];

  while (performance.now() - inicio < DURACION_FASE && total < MAX_BAJADA) {
    const bytes = tamanos[Math.min(paso, tamanos.length - 1)];
    const t0 = performance.now();
    const r = await fetch(urlBajada(bytes), { signal: senal, cache: 'no-store' });
    const lector = r.body.getReader();
    let recibidos = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      recibidos += value.length;
      total += value.length;
      const ahora = performance.now();
      ventana.push([ahora, value.length]);
      while (ventana.length && ahora - ventana[0][0] > 1000) ventana.shift();
      const enVentana = ventana.reduce((s, [, b]) => s + b, 0);
      const ancho = Math.max(200, ahora - ventana[0][0]);
      alAvanzar?.(Math.min(1, (ahora - inicio) / DURACION_FASE), mbps(enVentana, ancho));
      if (ahora - inicio > DURACION_FASE + 2000) {
        await lector.cancel();
        break;
      }
    }
    const dur = performance.now() - t0;
    if (bytes >= 1e6 && dur > 150) muestras.push(mbps(recibidos, dur));
    // Si va muy rápido, pasamos a un archivo más grande
    if (dur < 1500) paso++;
  }
  if (!muestras.length) muestras.push(mbps(total, performance.now() - inicio));
  return { velocidad: percentil(muestras, 0.9), bytes: total };
}

function subirUno(bytes, senal, alProgreso) {
  return new Promise((resolver, rechazar) => {
    const xhr = new XMLHttpRequest();
    const t0 = performance.now();
    xhr.open('POST', `${BASE}/__up`);
    xhr.upload.onprogress = (e) => alProgreso?.(e.loaded, performance.now() - t0);
    xhr.onload = () => resolver(performance.now() - t0);
    xhr.onerror = () => rechazar(new Error('No se pudo subir'));
    xhr.onabort = () => rechazar(new DOMException('Cancelado', 'AbortError'));
    senal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(new Uint8Array(bytes));
  });
}

export async function medirSubida({ senal, alAvanzar }) {
  const tamanos = [1e5, 1e6, 5e6, 1e7];
  const inicio = performance.now();
  const muestras = [];
  let total = 0;
  let paso = 0;

  while (performance.now() - inicio < DURACION_FASE && total < MAX_SUBIDA) {
    const bytes = tamanos[Math.min(paso, tamanos.length - 1)];
    const dur = await subirUno(bytes, senal, (enviados, ms) => {
      if (ms > 100) alAvanzar?.(Math.min(1, (performance.now() - inicio) / DURACION_FASE), mbps(enviados, ms));
    });
    total += bytes;
    if (bytes >= 1e6 && dur > 150) muestras.push(mbps(bytes, dur));
    alAvanzar?.(Math.min(1, (performance.now() - inicio) / DURACION_FASE), mbps(bytes, dur));
    if (dur < 1500) paso++;
  }
  if (!muestras.length) muestras.push(mbps(total, performance.now() - inicio));
  return { velocidad: percentil(muestras, 0.9), bytes: total };
}
