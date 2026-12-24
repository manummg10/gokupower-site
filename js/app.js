import { medirLatencia, medirBajada, medirSubida } from './medidor.js';

const $ = (s) => document.querySelector(s);

// ---------- Niveles de poder ----------
const NIVELES = [
  { desde: 0, nombre: 'Caracol', icono: '🐌', texto: 'Da para mensajes, correo y webs ligeras. Los vídeos en HD irán a trompicones.' },
  { desde: 5, nombre: 'Bicicleta', icono: '🚲', texto: 'Suficiente para una persona: vídeo en HD, música y videollamadas sencillas.' },
  { desde: 25, nombre: 'Moto', icono: '🏍️', texto: 'Buena conexión para casa: series en 4K y teletrabajo sin cortes.' },
  { desde: 100, nombre: 'Tren bala', icono: '🚄', texto: 'Muy rápida. Varias personas pueden ver 4K, jugar y trabajar a la vez.' },
  { desde: 300, nombre: 'Cohete', icono: '🚀', texto: 'Fibra de verdad: descargas de juegos enteros en minutos.' },
  { desde: 700, nombre: 'Velocidad luz', icono: '✨', texto: 'Lo máximo que se puede pedir en casa. Tu conexión no es el problema.' },
];
const nivelDe = (mbps) => NIVELES.reduce((idx, n, i) => (mbps >= n.desde ? i : idx), 0);

// ---------- Unidades ----------
let unidad = localStorage.getItem('podernet-unidad') === 'mbs' ? 'mbs' : 'mbps';
const conUnidad = (mbps) => (unidad === 'mbs' ? mbps / 8 : mbps);
const nombreUnidad = () => (unidad === 'mbs' ? 'MB/s' : 'Mbps');
function formatear(v) {
  if (v == null || Number.isNaN(v)) return '–';
  const x = conUnidad(v);
  return x >= 100 ? Math.round(x).toString() : x >= 10 ? x.toFixed(1) : x.toFixed(2);
}

// ---------- Esfera ----------
const PUNTOS = [0, 5, 10, 25, 50, 100, 250, 500, 1000];
const CX = 150, CY = 150, R = 118, INI = -135, ARCO = 270;
function fraccion(mbps) {
  if (mbps <= 0) return 0;
  for (let i = 1; i < PUNTOS.length; i++) {
    if (mbps <= PUNTOS[i]) {
      const t = (mbps - PUNTOS[i - 1]) / (PUNTOS[i] - PUNTOS[i - 1]);
      return (i - 1 + t) / (PUNTOS.length - 1);
    }
  }
  return 1;
}
const polar = (ang, r = R) => {
  const a = ((ang - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
};
function arco(desde, hasta) {
  const [x1, y1] = polar(desde);
  const [x2, y2] = polar(hasta);
  const grande = hasta - desde > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${R} ${R} 0 ${grande} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
function dibujarEsfera() {
  $('#arco-fondo').setAttribute('d', arco(INI, INI + ARCO));
  $('#marcas').innerHTML = PUNTOS.map((p, i) => {
    const ang = INI + (i / (PUNTOS.length - 1)) * ARCO;
    const [x, y] = polar(ang, R - 30);
    const etiqueta = unidad === 'mbs' ? +(p / 8).toFixed(p < 8 && p > 0 ? 1 : 0) : p;
    return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${etiqueta}</text>`;
  }).join('');
}
let valorMostrado = 0;
function ponerAguja(mbps) {
  valorMostrado = mbps;
  const f = fraccion(mbps);
  $('#aguja').style.transform = `rotate(${INI + f * ARCO}deg)`;
  $('#arco-valor').setAttribute('d', f > 0.002 ? arco(INI, INI + f * ARCO) : '');
  $('#cifra').textContent = formatear(mbps);
  document.body.dataset.nivel = nivelDe(mbps);
}

// Códigos de los centros de datos de Cloudflare más habituales
const CIUDADES = { MAD: 'Madrid', BCN: 'Barcelona', LIS: 'Lisboa', PAR: 'París', MRS: 'Marsella', LHR: 'Londres', FRA: 'Fráncfort', AMS: 'Ámsterdam', MXP: 'Milán', FCO: 'Roma', BRU: 'Bruselas', DUB: 'Dublín', ZRH: 'Zúrich', MIA: 'Miami', MEX: 'Ciudad de México', BOG: 'Bogotá', LIM: 'Lima', SCL: 'Santiago de Chile', EZE: 'Buenos Aires', GRU: 'São Paulo', UIO: 'Quito', CCS: 'Caracas', PTY: 'Panamá', SJO: 'San José', GDL: 'Guadalajara', QRO: 'Querétaro', MVD: 'Montevideo', ASU: 'Asunción' };
function nombrePais(codigo) {
  try {
    return new Intl.DisplayNames(['es'], { type: 'region' }).of(codigo);
  } catch {
    return codigo;
  }
}

// ---------- Estado ----------
let control = null;
let ultimo = null;

const fase = (t) => ($('#fase').textContent = t);
const barra = (p) => ($('#barra').style.width = `${Math.round(p * 100)}%`);
function metrica(id, valor, esVelocidad = false) {
  const li = $(`#m-${id}`);
  li.querySelector('b').textContent = valor == null ? '–' : esVelocidad ? formatear(valor) : Math.round(valor);
  li.classList.toggle('lista', valor != null);
}
function activa(id) {
  document.querySelectorAll('.metricas li').forEach((li) => li.classList.toggle('activa', li.id === `m-${id}`));
}

function aviso(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.classList.add('visible');
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => el.classList.remove('visible'), 3500);
}

async function empezar() {
  if (control) {
    control.abort();
    return;
  }
  control = new AbortController();
  const senal = control.signal;
  document.body.classList.add('midiendo');
  $('#ir .ir-texto').textContent = 'Cancelar';
  $('#ir').setAttribute('aria-label', 'Cancelar la prueba');
  $('#resultado').hidden = true;
  ['ping', 'jitter', 'bajada', 'subida'].forEach((m) => metrica(m, null));
  ponerAguja(0);
  barra(0);

  try {
    fase('Midiendo ping…');
    activa('ping');
    const lat = await medirLatencia({ senal, alAvanzar: (p, t) => { barra(p * 0.1); metrica('ping', t); } });
    metrica('ping', lat.ping);
    metrica('jitter', lat.jitter);
    if (lat.servidor?.colo) {
      const ciudad = CIUDADES[lat.servidor.colo];
      $('#servidor').textContent = `Servidor de Cloudflare: ${ciudad ? `${ciudad} (${lat.servidor.colo})` : lat.servidor.colo}${lat.servidor.pais ? ` · conectas desde ${nombrePais(lat.servidor.pais)}` : ''}.`;
    }

    fase('Midiendo bajada…');
    activa('bajada');
    const baj = await medirBajada({ senal, alAvanzar: (p, v) => { barra(0.1 + p * 0.45); ponerAguja(v); } });
    metrica('bajada', baj.velocidad, true);
    ponerAguja(baj.velocidad);

    fase('Midiendo subida…');
    activa('subida');
    await new Promise((r) => setTimeout(r, 400));
    const sub = await medirSubida({ senal, alAvanzar: (p, v) => { barra(0.55 + p * 0.45); ponerAguja(v); } });
    metrica('subida', sub.velocidad, true);

    barra(1);
    activa(null);
    ultimo = { fecha: Date.now(), bajada: baj.velocidad, subida: sub.velocidad, ping: lat.ping, jitter: lat.jitter };
    ponerAguja(baj.velocidad);
    fase('Velocidad de bajada');
    guardarResultado(ultimo);
    mostrarResultado(ultimo);
  } catch (e) {
    activa(null);
    barra(0);
    ponerAguja(0);
    if (e.name === 'AbortError') {
      fase('Prueba cancelada');
    } else {
      fase('No se pudo medir');
      aviso('No hemos podido conectar con el servidor de medición. Revisa tu conexión y vuelve a probar.');
    }
  } finally {
    control = null;
    document.body.classList.remove('midiendo');
    $('#ir .ir-texto').textContent = ultimo ? 'Otra vez' : 'Empezar';
    $('#ir').removeAttribute('aria-label');
  }
}

// ---------- Resultado ----------
function usos(r) {
  const e = (ok, regular) => (ok ? 'si' : regular ? 'regular' : 'no');
  return [
    { t: 'Navegar, redes sociales y correo', e: e(r.bajada >= 2, r.bajada >= 0.5) },
    { t: 'Series y vídeos en HD', e: e(r.bajada >= 8, r.bajada >= 4) },
    { t: 'Series en 4K', e: e(r.bajada >= 25, r.bajada >= 15) },
    { t: 'Videollamadas en HD', e: e(r.bajada >= 4 && r.subida >= 3 && r.ping < 100, r.subida >= 1.5 && r.ping < 200) },
    { t: 'Jugar online', e: e(r.ping < 40 && r.jitter < 15, r.ping < 90 && r.jitter < 40) },
    { t: 'Subir vídeos a la nube', e: e(r.subida >= 20, r.subida >= 5) },
    { t: 'Varias personas en 4K a la vez', e: e(r.bajada >= 100, r.bajada >= 50) },
  ];
}

function mostrarResultado(r) {
  const n = nivelDe(r.bajada);
  const nivel = NIVELES[n];
  $('#nivel-icono').textContent = nivel.icono;
  $('#nivel-titulo').textContent = nivel.nombre;
  $('#nivel-texto').textContent = nivel.texto;
  $('#escala').innerHTML = NIVELES.map(
    (x, i) => `<li class="${i === n ? 'actual' : i < n ? 'superado' : ''}" ${i === n ? 'aria-current="true"' : ''}><span>${x.icono}</span><small>${x.nombre}</small></li>`,
  ).join('');
  const nombres = { si: 'Sin problema', regular: 'Puede ir justo', no: 'No recomendable' };
  $('#usos').innerHTML = usos(r)
    .map((u) => `<li class="${u.e}"><span class="marca" aria-hidden="true">${u.e === 'si' ? '✓' : u.e === 'regular' ? '~' : '✕'}</span>${u.t}<em>${nombres[u.e]}</em></li>`)
    .join('');
  $('#resultado').hidden = false;
  requestAnimationFrame(() => $('#resultado').classList.add('entra'));
}

// ---------- Historial ----------
const CLAVE = 'podernet-historial';
const leerHistorial = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE)) || [];
  } catch {
    return [];
  }
};
function guardarResultado(r) {
  const lista = [r, ...leerHistorial()].slice(0, 20);
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* sin almacenamiento */
  }
  pintarHistorial();
}
function pintarHistorial() {
  const lista = leerHistorial();
  $('#historial').hidden = lista.length === 0;
  if (!lista.length) return;
  const max = Math.max(...lista.map((r) => r.bajada), 1);
  const mejor = Math.max(...lista.map((r) => r.bajada));
  $('#grafica').innerHTML = [...lista].slice(0, 12).reverse().map((r) => {
    const n = nivelDe(r.bajada);
    return `<div class="g-barra" style="--h:${Math.max(4, (r.bajada / max) * 100)}%" data-n="${n}" title="${formatear(r.bajada)} ${nombreUnidad()}"><span>${formatear(r.bajada)}</span></div>`;
  }).join('');
  const fecha = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  $('#tabla').innerHTML = lista.map((r) => `<tr class="${r.bajada === mejor ? 'mejor' : ''}">
      <td>${fecha.format(r.fecha)}${r.bajada === mejor && lista.length > 1 ? ' <span class="record">Récord</span>' : ''}</td>
      <td>${formatear(r.bajada)} ${nombreUnidad()}</td>
      <td>${formatear(r.subida)} ${nombreUnidad()}</td>
      <td>${Math.round(r.ping)} ms</td>
      <td>${NIVELES[nivelDe(r.bajada)].icono} ${NIVELES[nivelDe(r.bajada)].nombre}</td></tr>`).join('');
}

// ---------- Compartir ----------
async function compartir() {
  if (!ultimo) return;
  const n = NIVELES[nivelDe(ultimo.bajada)];
  const texto = `Mi internet tiene nivel ${n.nombre} ${n.icono}: ↓ ${formatear(ultimo.bajada)} ${nombreUnidad()} · ↑ ${formatear(ultimo.subida)} ${nombreUnidad()} · ping ${Math.round(ultimo.ping)} ms. ¿Y el tuyo?`;
  const url = location.origin + location.pathname;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'PoderNet', text: texto, url });
      return;
    }
    await navigator.clipboard.writeText(`${texto} ${url}`);
    aviso('Resultado copiado. Pégalo donde quieras.');
  } catch (e) {
    if (e.name !== 'AbortError') aviso('No se ha podido compartir.');
  }
}

// ---------- Unidades ----------
function cambiarUnidad(u) {
  unidad = u;
  localStorage.setItem('podernet-unidad', u);
  document.querySelectorAll('[data-unidad]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.unidad === u)));
  $('#unidad-cifra').textContent = nombreUnidad();
  document.querySelectorAll('.metricas .u').forEach((s) => (s.textContent = nombreUnidad()));
  $('#cifra').textContent = formatear(valorMostrado);
  dibujarEsfera();
  ['bajada', 'subida'].forEach((m) => {
    if (ultimo) metrica(m, ultimo[m], true);
  });
  pintarHistorial();
}

// ---------- Inicio ----------
ponerAguja(0);
cambiarUnidad(unidad);
pintarHistorial();
$('#ir').addEventListener('click', empezar);
$('#repetir').addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  empezar();
});
$('#compartir').addEventListener('click', compartir);
document.querySelectorAll('[data-unidad]').forEach((b) => b.addEventListener('click', () => cambiarUnidad(b.dataset.unidad)));
$('#borrar-historial').addEventListener('click', () => {
  if (!confirm('¿Borrar todas tus pruebas guardadas?')) return;
  localStorage.removeItem(CLAVE);
  pintarHistorial();
});
