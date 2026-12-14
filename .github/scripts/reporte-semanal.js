// Informe semanal de QA: un PDF por proyecto (para reenviar al cliente) y un mail interno con
// el resumen de todos los proyectos.
//
// Arma todo con datos reales de GitHub Actions (las corridas programadas de la semana): cuántas
// rondas de prueba se hicieron, cuáles pasaron, qué falló y cuándo se resolvió. No vuelve a
// correr ningún test.
//
// Uso:
//   node .github/scripts/reporte-semanal.js --salida <carpeta> [--ultimos 7] [--enviar]
//   --ultimos N  usa los últimos N días hasta ahora (para vistas previas). Sin esto toma la
//                semana anterior completa, de lunes a domingo (hora de Argentina).
//   --enviar     manda el mail. Sin esto solo deja los PDF y el mail en HTML en la carpeta.
//   --simular-resoluciones  (vista previa) lista las pantallas de la suite multi-resolución
//                aunque todavía no tenga corridas en el período.
//   --slack      en vez del mail interno, manda al canal de Slack de los PM un mensaje por
//                proyecto con su resumen y su PDF, en el idioma del cliente (idiomas en
//                tests/config/reporte.js). Ver .github/workflows/informe-clientes-slack.yml.
//   --sin-enviar (con --slack) arma los PDF y los mensajes en la carpeta pero no los manda.
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY; para enviar: MAIL_USERNAME, MAIL_PASSWORD (contraseña
// de aplicación de Gmail), REPORTE_DESTINATARIOS (separados por coma), REPORTE_FIRMA.
// Para Slack: SLACK_BOT_TOKEN (app con permisos chat:write y files:write, invitada al canal),
// SLACK_CANAL (ID del canal), REPORTE_FIRMA_EN (firma en inglés, opcional).
//
// El mail interno y sus PDF van siempre en español, igual que antes.
//
// Cómo se interpreta cada corrida de un job (ver los workflows):
// - ok: pasó todo en la primera pasada.
// - recuperada: algo falló pero pasó en la re-ejecución de 3 minutos después (corte de red,
//   popup, CDN lento). No se informa al cliente.
// - falla: falló en las dos pasadas (6 intentos). Es lo que alerta a Slack.
// - infra: falló GitHub (npm, instalación del navegador) antes de probar la tienda. No cuenta.
// Las fallas seguidas forman un "incidente" que termina en la primera corrida que pasa. Si entre
// la última falla y esa corrida hubo un commit que nombra al proyecto (ej. "fix: Ena Sport
// reemplazó los filtros..."), el incidente se informa como ajuste de las pruebas por un cambio
// en el sitio, no como una falla de la tienda.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '..', '..');
const sites = require(path.join(RAIZ, 'tests/config/sites.js'));
const cfg = require(path.join(RAIZ, 'tests/config/reporte.js'));
const { resoluciones } = require(path.join(RAIZ, 'tests/config/resoluciones.js'));
const { COLORES: C, FUENTE, FUENTE_LINK, logoSvg, proporcion } = require('./marca-latech');

const REPO = process.env.GITHUB_REPOSITORY || 'angel-arellan/reval-qa-tests';
const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const TZ = 'America/Argentina/Buenos_Aires';
const FIRMA = process.env.REPORTE_FIRMA || 'Equipo de QA · LATECH';
const MAX_LOGS = 120;

// Idioma del texto que se está armando. El mail interno y sus PDF van siempre en español; para
// Slack cada proyecto va en el idioma de su cliente (cfg.idiomas). L('texto', 'text') elige.
let IDIOMA = 'es';
const L = (es, en) => (IDIOMA === 'en' ? en : es);
const LOCALE = () => L('es-AR', 'en-US');
const firma = () => L(FIRMA, process.env.REPORTE_FIRMA_EN || 'QA Team · LATECH');
const idiomaDe = (p) => (cfg.idiomas || {})[p.id] || 'es';

// Frecuencia programada de cada workflow (en horas), para comparar rondas previstas vs reales.
const FRECUENCIA_HORAS = {
  'playwright.yml': 1,
  'playwright-multisite.yml': 1,
  'playwright-multisite-salud.yml': 2,
  'playwright-resoluciones.yml': 4,
};

// ---------------------------------------------------------------------------------------------
// Utilidades

const args = process.argv.slice(2);
const arg = (n) => {
  const i = args.indexOf(n);
  return i === -1 ? null : args[i + 1];
};
const SALIDA = path.resolve(arg('--salida') || 'reporte-semanal');
const ULTIMOS = Number(arg('--ultimos')) || 0;
const ENVIAR = args.includes('--enviar');
// Solo para vistas previas: muestra la lista de pantallas de la suite multi-resolución aunque
// todavía no haya corrido en el período.
const SIMULAR_RESOLUCIONES = args.includes('--simular-resoluciones');
const SLACK = args.includes('--slack');
const SIN_ENVIAR = args.includes('--sin-enviar');
// Slack: reenviar solo estos proyectos (ids separados por coma), como corrección del informe ya mandado.
const SOLO = (arg('--solo') || '').split(',').map((x) => x.trim()).filter(Boolean);

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const normalizar = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const plural = (n, uno, varios) => `${n.toLocaleString(LOCALE())} ${n === 1 ? uno : varios}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function partes(d) {
  return Object.fromEntries(
    new Intl.DateTimeFormat('es-AR', {
      timeZone: TZ, weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(d).map((p) => [p.type, p.value])
  );
}
const diaMes = (d) => {
  if (IDIOMA === 'en') return d.toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });
  const p = partes(d); return `${p.day}/${p.month}`;
};
const fechaHora = (d) => {
  if (IDIOMA === 'en') {
    const dia = d.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric' });
    return `${dia}, ${d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })} (Argentina time)`;
  }
  const p = partes(d); return `${p.weekday} ${p.day}/${p.month}, ${p.hour}:${p.minute} h`;
};

function periodo() {
  const ahora = new Date();
  // cierre: hasta dónde se miran las corridas posteriores a la semana, solo para saber si algo que
  // seguía fallando el domingo ya se resolvió (o se ajustó la prueba) antes de mandar el informe.
  if (ULTIMOS) return { desde: new Date(ahora - ULTIMOS * 864e5), hasta: ahora, cierre: ahora };
  // Lunes 00:00 de esta semana en Argentina (UTC-3, sin horario de verano) → semana anterior.
  const art = new Date(ahora.getTime() - 3 * 3600e3);
  const dow = (art.getUTCDay() + 6) % 7;
  const lunes = Date.UTC(art.getUTCFullYear(), art.getUTCMonth(), art.getUTCDate() - dow) + 3 * 3600e3;
  return { desde: new Date(lunes - 7 * 864e5), hasta: new Date(lunes - 1000), cierre: ahora };
}

async function gh(ruta, { texto = false } = {}) {
  const url = ruta.startsWith('http') ? ruta : `https://api.github.com${ruta}`;
  for (let intento = 0; intento < 4; intento++) {
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'reporte-semanal-qa' },
    });
    if (r.status === 404 || r.status === 410) return null;
    if (r.ok) return texto ? r.text() : r.json();
    if (r.status >= 500 || r.status === 429 || r.status === 403) {
      await sleep(3000 * (intento + 1));
      continue;
    }
    throw new Error(`GitHub API respondió ${r.status} en ${ruta}`);
  }
  throw new Error(`GitHub API no respondió en ${ruta}`);
}

async function enParalelo(items, limite, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, async () => {
    while (i < items.length) {
      const j = i++;
      out[j] = await fn(items[j]);
    }
  }));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Proyectos y qué se les prueba

function contadorPorPrefijo(prefijo, filtroArchivo, sinCompra) {
  return (t) => filtroArchivo(t.file) && t.title.startsWith(prefijo) && !(sinCompra && /-04:/.test(t.title));
}

function revisamosTienda(site) {
  const filas = [];
  const tienda = site.ecommerce !== false;
  filas.push(['inicio', L('Página de inicio y menú', 'Home page and menu'), site.header?.hasMegaMenu
    ? L('La página carga sin errores, se ven el logo y el pie de página, y el menú principal se despliega y lleva a una categoría.',
      'The page loads without errors, the logo and footer are visible, and the main menu opens and leads to a category.')
    : L('La página carga sin errores, se ven el logo y el pie de página, y los links del menú llevan a su sección.',
      'The page loads without errors, the logo and footer are visible, and the menu links lead to their sections.')]);
  if (tienda) {
    filas.push(['buscador', L('Buscador', 'Search'), L(
      `Buscamos un producto (por ejemplo «${site.search?.term}») y verificamos que aparezcan resultados y que se pueda entrar a uno.`,
      `We search for a product (for example “${site.search?.term}”) and check that results appear and that one can be opened.`)]);
    filas.push(['catalogo', L('Catálogo y filtros', 'Catalog and filters'), site.collection?.filters?.enabled
      ? L('Una categoría muestra productos, se aplica un filtro (talle, color, tipo, etc.) y se abre un producto.',
        'A category shows products, a filter is applied (size, color, type, etc.) and a product is opened.')
      : L('Una categoría muestra productos y se puede abrir uno.', 'A category shows products and one can be opened.')]);
    if (!site.knownProductionBug) {
      filas.push(['compra', L('Producto, carrito y checkout', 'Product, cart and checkout'), L(
        'Elegimos una variante, agregamos al carrito, cambiamos la cantidad y llegamos hasta la página de pago. Nunca se completa una compra.',
        'We choose a variant, add it to the cart, change the quantity and go all the way to the payment page. A purchase is never completed.')]);
    }
    filas.push(['cuenta', L('Cuenta de cliente y páginas legales', 'Customer account and legal pages'), L(
      'El ingreso a la cuenta, los términos y condiciones y la política de privacidad cargan bien.',
      'The account login, the terms and conditions and the privacy policy load correctly.')]);
  }
  filas.push(['celular', L('Celulares y tablets', 'Phones and tablets'), tienda
    ? L('En celular el menú se abre, la ficha de producto muestra foto, precio y botón de compra, y nada se sale de la pantalla.',
      'On mobile the menu opens, the product page shows the photo, price and buy button, and nothing overflows the screen.')
    : L('En celular el menú se abre y nada se sale de la pantalla.', 'On mobile the menu opens and nothing overflows the screen.')]);
  filas.push(['tecnico', L('Salud técnica', 'Technical health'), L(
    'Sin errores en el código del sitio, links rotos, imágenes caídas ni textos mal cargados, y la página de «no encontrado» funciona.',
    'No errors in the site code, broken links, missing images or badly loaded text, and the “page not found” page works.')]);
  return [...filas, ...((IDIOMA === 'en' && (cfg.revisamosExtraEn || {})[site.id]) || (cfg.revisamosExtra || {})[site.id] || [])];
}

function proyectos() {
  const lista = sites
    .filter((s) => !cfg.excluir.includes(s.id))
    .map((s) => {
      const sinCompra = !!s.knownProductionBug;
      return {
        id: s.id,
        nombre: (cfg.nombres || {})[s.id] || s.name,
        url: s.baseUrl,
        site: s,
        nota: cfg.notas[s.id] || null,
        revisamos: revisamosTienda(s),
        suites: [
          { clave: 'funcional', workflow: 'playwright-multisite.yml', job: `Storefront - ${s.name}`, contar: contadorPorPrefijo(`${s.id}-`, (f) => f === 'storefront-multisite.spec.js', sinCompra) },
          { clave: 'salud', workflow: 'playwright-multisite-salud.yml', job: `Salud y Responsive - ${s.name}`, contar: contadorPorPrefijo(`${s.id}-`, (f) => /^storefront-multisite-(salud|responsive)\.spec\.js$/.test(f), false) },
          { clave: 'resoluciones', workflow: 'playwright-resoluciones.yml', job: `Resoluciones - ${s.name}`, contar: contadorPorPrefijo(`${s.id}-`, (f) => f.startsWith('generados/') || f === 'web-latech.spec.js', sinCompra) },
        ],
      };
    });
  for (const e of cfg.extras) {
    lista.push({
      ...e,
      nota: cfg.notas[e.id] || null,
      suites: e.suites.map((su) => ({
        ...su,
        contar: su.prefijo
          ? contadorPorPrefijo(su.prefijo, (f) => f.startsWith('generados/'), false)
          : (t) => su.archivos.includes(t.file) && !(su.excluirTitulos && su.excluirTitulos.test(t.title)),
      })),
    });
  }
  return lista;
}

// Lista todos los tests (sin correrlos) para saber cuántas pruebas hace cada ronda.
function listarTests() {
  execSync('node tests/resoluciones/generar.js', { cwd: RAIZ, stdio: 'ignore' });
  const archivo = path.join(os.tmpdir(), `lista-tests-${process.pid}.json`);
  execSync('npx playwright test --list --reporter=json', {
    cwd: RAIZ,
    stdio: 'ignore',
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: archivo, PLAYWRIGHT_JSON_OUTPUT_FILE: archivo },
  });
  const json = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  const tests = [];
  const recorrer = (suite, archivoSuite) => {
    const file = suite.file || archivoSuite;
    (suite.specs || []).forEach((sp) => tests.push({ file: (sp.file || file).replace(/^tests\//, ''), title: sp.title }));
    (suite.suites || []).forEach((s) => recorrer(s, file));
  };
  (json.suites || []).forEach((s) => recorrer(s, s.file));
  return tests;
}

// ---------------------------------------------------------------------------------------------
// Datos de GitHub Actions

function clasificarJob(job) {
  if (['cancelled', 'skipped'].includes(job.conclusion) || !job.conclusion) return 'omitida';
  const pasos = job.steps || [];
  // "Run <algo>" con nombre propio (los pasos sin nombre que usan una action se llaman
  // "Run actions/checkout@v4", etc.).
  const correr = pasos.find((s) => /^Run (?![\w.-]+\/[\w.-]+@)/.test(s.name));
  const confirmar = pasos.find((s) => /^Confirmar fallas/.test(s.name));
  if (!correr || !correr.conclusion || correr.conclusion === 'skipped') return 'infra';
  if (confirmar?.conclusion === 'failure') return 'falla';
  if (job.conclusion === 'success') return confirmar?.conclusion === 'success' ? 'recuperada' : 'ok';
  return 'infra';
}

// El paso de alerta (.github/scripts/alerta-slack.js) imprime en el log "• *<test>:* <motivo>".
function fallasDelLog(log) {
  const vistos = new Map();
  for (const linea of (log || '').split('\n')) {
    const m = linea.match(/• \*(.+?):\* (.+?)\s*$/);
    if (m && !vistos.has(m[1])) vistos.set(m[1], m[2]);
  }
  return [...vistos].map(([nombre, motivo]) => ({ nombre, motivo }));
}

async function corridas(workflow, { desde, hasta }, { soloProgramadas = true } = {}) {
  const rango = `${desde.toISOString().replace(/\.\d+Z$/, 'Z')}..${hasta.toISOString().replace(/\.\d+Z$/, 'Z')}`;
  const out = [];
  for (let pagina = 1; pagina <= 10; pagina++) {
    const d = await gh(`/repos/${REPO}/actions/workflows/${workflow}/runs?${soloProgramadas ? 'event=schedule&' : ''}per_page=100&page=${pagina}&created=${encodeURIComponent(rango)}`);
    if (!d) return null; // el workflow todavía no existe en GitHub
    out.push(...d.workflow_runs);
    if (d.workflow_runs.length < 100) break;
  }
  return out.filter((r) => r.status === 'completed');
}

// Rendimiento (Lighthouse) y seguridad: lee las líneas que dejan .github/scripts/lighthouse.js
// y seguridad.js en el log de calidad-diaria.yml. Lighthouse: mediana de la semana por métrica.
// Seguridad: la última medición; estabilidad: promedio de la semana.
const mediana = (v) => {
  const n = v.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return n.length ? n[Math.floor((n.length - 1) / 2)] : null;
};
async function recolectarCalidad(rango) {
  const lh = {};
  const seg = {};
  const runs = ((await corridas('calidad-diaria.yml', rango, { soloProgramadas: false })) || []).filter((r) => r.conclusion === 'success');
  for (const run of runs.sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
    const jobs = (await gh(`/repos/${REPO}/actions/runs/${run.id}/jobs`))?.jobs || [];
    for (const job of jobs) {
      const log = await gh(`/repos/${REPO}/actions/jobs/${job.id}/logs`, { texto: true }).catch(() => null);
      for (const linea of (log || '').split('\n')) {
        const m = linea.match(/(LIGHTHOUSE_RESULTADO|SEGURIDAD_RESULTADO) (\{.*\})\s*$/);
        if (!m) continue;
        let d;
        try { d = JSON.parse(m[2]); } catch { continue; }
        if (m[1] === 'LIGHTHOUSE_RESULTADO') ((lh[d.id] ||= {})[d.estrategia] ||= []).push(d);
        else (seg[d.id] ||= []).push(d);
      }
    }
  }
  const lighthouse = {};
  for (const [id, porEstrategia] of Object.entries(lh)) {
    lighthouse[id] = {};
    for (const [estr, med] of Object.entries(porEstrategia)) {
      lighthouse[id][estr] = { mediciones: med.length };
      for (const k of ['rendimiento', 'accesibilidad', 'buenasPracticas', 'seo', 'lcpMs']) lighthouse[id][estr][k] = mediana(med.map((x) => x[k]));
    }
  }
  const seguridad = {};
  for (const [id, lista] of Object.entries(seg)) {
    const validas = lista.filter((x) => !x.error);
    if (!validas.length) continue;
    const ultimo = validas[validas.length - 1];
    const est = validas.map((x) => x.estabilidad).filter(Boolean);
    seguridad[id] = {
      ...ultimo,
      estabilidadSemana: {
        visitas: est.reduce((n, e) => n + e.visitas, 0),
        errores: est.reduce((n, e) => n + e.errores, 0),
        promedioMs: mediana(est.map((e) => e.promedioMs)),
      },
    };
  }
  return { lighthouse, seguridad };
}

const AREAS = [
  ['celular', /^(Mobile|Tablet|Responsive|Celular)\b/i],
  ['contacto', /Formulario/i],
  ['inicio', /p[aá]ginas del sitemap|men[uú] lleva|Casos de [eé]xito/i],
  ['inicio', /^Home\b|Link de categor/i],
  ['buscador', /Buscador/i],
  ['catalogo', /Cat[aá]logo/i],
  ['compra', /Carrito|Checkout|PDP/i],
  ['admin', /^(STG|PROD) - (TC|PANEL)/],
  ['cuenta', /Login|Cuenta|Perfil|Pedidos|Suscripciones|Direcci[oó]n|T[eé]rminos|Privacidad|Pol[ií]ticas/i],
  ['tecnico', /Visual|Excepciones|Recursos|Links internos|contenido roto|Tracking|404|Precio|Im[aá]genes/i],
];
const areaDe = (nombre) => (AREAS.find(([, re]) => re.test(nombre)) || ['otro'])[0];
const dispositivoDe = (nombre) => (nombre.match(/\[([^\]]+)\]\s*$/) || [])[1] || null;

const TEXTO_AREA = {
  inicio: 'La página de inicio o el menú principal no funcionaron como se esperaba.',
  buscador: 'El buscador no devolvió resultados o no permitió entrar a un producto.',
  catalogo: 'La categoría o los filtros no respondieron correctamente.',
  compra: 'No se pudo completar el recorrido hasta la página de pago (agregar al carrito, carrito o checkout).',
  cuenta: 'El acceso a la cuenta o alguna página legal no cargó.',
  celular: 'En celular o tablet, alguna parte de la tienda no se mostró correctamente.',
  tecnico: 'Detectamos errores técnicos (archivos, enlaces o imágenes que no cargaban).',
  admin: 'Alguna sección del panel de administración no cargó correctamente.',
  contacto: 'El formulario de contacto no se mostró correctamente.',
  otro: 'Una de las pruebas automáticas no pasó.',
};
const NOMBRE_AREA = {
  inicio: 'página de inicio y menú', buscador: 'buscador', catalogo: 'catálogo y filtros', compra: 'carrito y checkout',
  cuenta: 'cuenta de cliente', contacto: 'formulario de contacto', celular: 'celulares y tablets', tecnico: 'salud técnica', admin: 'panel de administración', otro: 'pruebas generales',
};
const TEXTO_AREA_EN = {
  inicio: 'The home page or the main menu did not work as expected.',
  buscador: 'The search returned no results or did not let us open a product.',
  catalogo: 'The category page or the filters did not respond correctly.',
  compra: 'We could not complete the journey to the payment page (add to cart, cart or checkout).',
  cuenta: 'The account login or one of the legal pages did not load.',
  celular: 'On phones or tablets, part of the store was not displayed correctly.',
  tecnico: 'We detected technical errors (files, links or images that did not load).',
  admin: 'A section of the admin panel did not load correctly.',
  contacto: 'The contact form was not displayed correctly.',
  otro: 'One of the automated tests did not pass.',
};
const NOMBRE_AREA_EN = {
  inicio: 'home page and menu', buscador: 'search', catalogo: 'catalog and filters', compra: 'cart and checkout',
  cuenta: 'customer account', contacto: 'contact form', celular: 'phones and tablets', tecnico: 'technical health', admin: 'admin panel', otro: 'general tests',
};
const nombreArea = (a) => L(NOMBRE_AREA, NOMBRE_AREA_EN)[a];
const textoArea = (a) => L(TEXTO_AREA, TEXTO_AREA_EN)[a];
const yy = () => L(' y ', ' and ');

const motivos0 = (inc) => [...inc.tests.values()];
const diaISO = (d) => { const x = partes(d); return `${x.year}-${x.month.padStart(2, '0')}-${x.day.padStart(2, '0')}`; };

async function recolectar(lista, rango) {
  const workflows = [...new Set(lista.flatMap((p) => p.suites.map((s) => s.workflow)))];
  const porJob = new Map(); // nombre de job → [{ run, job, estado }]
  const rondas = {}; // workflow → cantidad de corridas programadas
  for (const wf of workflows) {
    const runs = await corridas(wf, { desde: rango.desde, hasta: rango.cierre || rango.hasta });
    if (runs === null) continue; // workflow nuevo que todavía no está en GitHub
    rondas[wf] = runs.filter((r) => new Date(r.created_at) <= rango.hasta).length;
    const conJobs = await enParalelo(runs, 6, async (run) => ({
      run,
      jobs: (await gh(`/repos/${REPO}/actions/runs/${run.id}/jobs?per_page=100`))?.jobs || [],
    }));
    for (const { run, jobs } of conJobs) {
      for (const job of jobs) {
        // Multi-resolución: un job por tienda y resolución ("Resoluciones - <tienda> · <pantalla>").
        const clave = `${wf}::${wf === 'playwright-resoluciones.yml' ? job.name.replace(/ · .*$/, '') : job.name}`;
        if (!porJob.has(clave)) porJob.set(clave, []);
        const pantalla = wf === 'playwright-resoluciones.yml' ? (job.name.split(' · ')[1] || null) : null;
        porJob.get(clave).push({ run, job, pantalla, fecha: new Date(run.created_at), sha: run.head_sha, estado: clasificarJob(job) });
      }
    }
  }

  // Logs de las fallas confirmadas: qué test falló y por qué.
  const fallas = [...porJob.values()].flat().filter((e) => e.estado === 'falla').sort((a, b) => b.fecha - a.fecha).slice(0, MAX_LOGS);
  await enParalelo(fallas, 6, async (e) => {
    const log = await gh(`/repos/${REPO}/actions/jobs/${e.job.id}/logs`, { texto: true }).catch(() => null);
    if (log === null) return;
    if (/Sin tests fallidos en el reporte/.test(log)) e.estado = 'infra';
    e.tests = fallasDelLog(log);
  });

  // Si una corrida tiene varios jobs de la misma tienda (uno por resolución), cuentan como una
  // sola ronda: la peor de las resoluciones, con las fallas de todas. Se guarda qué pantallas
  // corrieron y cuáles fallaron: cada ronda prueba un lote distinto, y una falla solo se da por
  // resuelta cuando vuelven a pasar las pantallas que fallaron (no las de otro lote).
  const PESO = { falla: 4, recuperada: 3, ok: 2, infra: 1, omitida: 0 };
  for (const [clave, serie] of porJob) {
    const porRun = new Map();
    for (const e of serie) {
      const previo = porRun.get(e.run.id);
      const marcar = (x) => {
        if (!e.pantalla) return;
        x.pantallas.add(e.pantalla);
        if (e.estado === 'falla') x.pantallasFalla.add(e.pantalla);
      };
      if (!previo) {
        const x = { ...e, pantallas: new Set(), pantallasFalla: new Set() };
        marcar(x);
        porRun.set(e.run.id, x);
        continue;
      }
      marcar(previo);
      if (PESO[e.estado] > PESO[previo.estado]) Object.assign(previo, { estado: e.estado, job: e.job });
      if (e.tests) previo.tests = [...(previo.tests || []), ...e.tests];
    }
    porJob.set(clave, [...porRun.values()]);
  }

  const compararCache = new Map();
  const commitsEntre = async (base, head) => {
    const k = `${base}...${head}`;
    if (!compararCache.has(k)) compararCache.set(k, gh(`/repos/${REPO}/compare/${k}`).then((c) => c?.commits || []).catch(() => []));
    return compararCache.get(k);
  };
  // Último commit de main a una fecha dada ('main' si la fecha es futura).
  const shaCache = new Map();
  const mainA = (fecha) => {
    if (fecha > new Date()) return 'main';
    const k = fecha.toISOString().replace(/\.\d+Z$/, 'Z');
    if (!shaCache.has(k)) shaCache.set(k, gh(`/repos/${REPO}/commits?sha=main&until=${encodeURIComponent(k)}&per_page=1`).then((c) => c?.[0]?.sha || 'main').catch(() => 'main'));
    return shaCache.get(k);
  };

  for (const p of lista) {
    p.incidentes = [];
    p.stats = { rondas: 0, ok: 0, recuperadas: 0, fallas: 0, infra: 0, pruebas: 0, porSuite: {} };
    for (const su of p.suites) {
      const serie = (porJob.get(`${su.workflow}::${su.job}`) || []).sort((a, b) => a.fecha - b.fecha);
      const st = { rondas: 0, ok: 0, recuperadas: 0, fallas: 0, infra: 0 };
      let actual = null;
      // ¿Esta ronda volvió a probar alguna de las pantallas que fallaron?
      const cubre = (e) => !actual.pantallas.size || !e.pantallas?.size || [...actual.pantallas].some((x) => e.pantallas.has(x));
      for (const e of serie) {
        if (e.estado === 'omitida') continue;
        // Después de la semana: solo sirve para cerrar lo que quedó abierto el domingo.
        if (e.fecha > rango.hasta) {
          if (!actual) break;
          if (e.estado === 'infra') continue;
          if (e.estado === 'falla') { actual.ultimaFalla = e; continue; }
          if (!cubre(e)) continue;
          actual.fin = e.fecha;
          actual.finSha = e.sha;
          actual.cerradoDespues = true;
          p.incidentes.push(actual);
          actual = null;
          break;
        }
        if (e.estado === 'infra') { st.infra++; continue; }
        st.rondas++;
        p.stats.pruebas += su.cantidad || 0;
        if (e.estado === 'falla') {
          st.fallas++;
          if (!actual) actual = { suite: su.clave, inicio: e.fecha, corridas: [], tests: new Map(), pantallas: new Set() };
          (e.pantallasFalla || []).forEach((x) => actual.pantallas.add(x));
          actual.corridas.push(e);
          actual.ultimaFalla = e;
          (e.tests || []).forEach((t) => actual.tests.set(t.nombre, t.motivo));
        } else {
          st[e.estado === 'ok' ? 'ok' : 'recuperadas']++;
          if (actual && cubre(e)) {
            actual.fin = e.fecha;
            actual.finSha = e.sha;
            p.incidentes.push(actual);
            actual = null;
          }
        }
      }
      if (actual) p.incidentes.push(actual);
      p.stats.porSuite[su.clave] = st;
      for (const k of ['rondas', 'ok', 'recuperadas', 'fallas', 'infra']) p.stats[k] += st[k];
    }

    for (const inc of p.incidentes) {
      inc.areas = [...new Set([...inc.tests.keys()].map(areaDe))];
      if (!inc.areas.length) inc.areas = ['otro'];
      inc.dispositivos = [...new Set([...inc.tests.keys()].map(dispositivoDe).filter(Boolean))];
      inc.causa = 'sitio';
      // Falta o rechazo de la clave de Reval: es configuración nuestra, no un problema del cliente.
      // No cambia el estado ni aparece en el PDF (las alertas de Slack ya avisan al equipo).
      if (motivos0(inc).length && motivos0(inc).every((m) => /No se pudo entrar al panel de Reval/i.test(m))) {
        inc.causa = 'config';
        continue;
      }
      // "Bloqueo en X" = la página respondió con el desafío anti-robots ("Just a moment...")
      // a los servidores de GitHub. Un comprador real no lo ve: no es una caída de la tienda.
      // Si la mayoría de las pruebas que fallaron chocaron con esa verificación, el resto de la
      // misma tanda tampoco es confiable (la tienda estaba frenando a los servidores de prueba).
      const motivos = [...inc.tests.values()];
      const bloqueos = motivos.filter((m) => /^Bloqueo en |Just a moment|anti-?bot|HTTP 429/i.test(m)).length;
      if (motivos.length && bloqueos * 2 >= motivos.length) inc.causa = 'bloqueo';
      // Marcado a mano como interno en tests/config/reporte.js (incidentesInternos).
      const manual = (cfg.incidentesInternos || []).find((m) => m.proyecto === p.id && diaISO(inc.inicio) >= m.desde && (!m.hasta || diaISO(inc.inicio) <= m.hasta));
      if (inc.causa === 'sitio' && manual) {
        inc.causa = 'ajuste';
        inc.commit = `marcado a mano: ${manual.motivo || ''}`;
      }
      // Caída clara del sitio (no carga, error del servidor, página inexistente) vs. una prueba que
      // dejó de encontrar algo, que puede ser un cambio de diseño: se informan distinto mientras
      // siguen abiertas.
      // (Un 404 de un producto puntual no cuenta: suele ser un producto dado de baja.)
      inc.caida = [...inc.tests.values()].some((m) => /La p[aá]gina no carg[oó]|no respondi[oó] a tiempo|Error 500|net::ERR|ERR_[A-Z]/i.test(m));
      // Si desde la primera falla hasta 24 h después de normalizarse (o, si sigue abierta, hasta hoy)
      // hubo un commit en main que nombra al proyecto, fue un ajuste de nuestras pruebas. Las 24 h
      // cubren las pruebas que pasan de casualidad una vez justo antes del arreglo.
      const desdeSha = inc.corridas[0]?.sha || inc.ultimaFalla.sha;
      const hastaSha = inc.fin ? await mainA(new Date(inc.fin.getTime() + 24 * 3600e3)) : 'main';
      if (inc.causa === 'sitio' && desdeSha && hastaSha !== desdeSha) {
        const commits = await commitsEntre(desdeSha, hastaSha);
        const claves = [normalizar(p.nombre), normalizar(p.id)];
        const ajuste = commits.find((c) => claves.some((k) => k && normalizar(c.commit.message).includes(k)));
        if (ajuste) {
          inc.causa = 'ajuste';
          inc.commit = ajuste.commit.message.split('\n')[0];
        }
      }
      // Confirmado a mano como falla real de la tienda (tests/config/reporte.js, incidentesConfirmados).
      const confirmado = (cfg.incidentesConfirmados || []).find((m) => m.proyecto === p.id && diaISO(inc.inicio) >= m.desde && (!m.hasta || diaISO(inc.inicio) <= m.hasta));
      // Una confirmación manual de QA pesa más que un ajuste nuestro en la misma tienda.
      if ((inc.causa === 'sitio' || inc.causa === 'ajuste') && confirmado) {
        inc.causa = 'sitio';
        inc.confirmado = true;
        inc.textoConfirmado = confirmado.texto || null;
        inc.textoConfirmadoEn = confirmado.textoEn || null;
      }
    }
    p.incidentes.sort((a, b) => a.inicio - b.inicio);
  }
  return rondas;
}

// ---------------------------------------------------------------------------------------------
// Textos

// Qué ve el cliente (PDF, resumen de Slack y resumen del mail): solo fallas reales de su tienda,
// dichas en concreto (qué falló, cuándo y en qué pantallas). Cuenta como real:
// - una falla que se normalizó sin ningún ajuste de nuestras pruebas (la tienda falló un rato y
//   volvió), si se sabe qué sección fue;
// - una falla abierta en la que la página directamente no carga (caída, error del servidor);
// - una falla abierta que QA confirmó a mano como de la tienda (incidentesConfirmados en
//   tests/config/reporte.js).
// Lo que sigue fallando sin confirmar puede ser de la tienda o de nuestras pruebas: al cliente no
// se le dice nada (ni «no pudimos validar» ni «puede ser un cambio») y queda como nota interna
// concreta para QA y los PM. Los ajustes de nuestras pruebas, los bloqueos anti-robots y la falta
// de una clave nuestra no aparecen en ningún lado. (Pedido del usuario, 08-dic-2026.)
const sinSeccion = (i) => i.areas.length === 1 && i.areas[0] === 'otro';
const esReal = (i) => i.causa === 'sitio' && !sinSeccion(i) && (!!i.fin || i.caida || i.confirmado);
const delCliente = (p) => p.incidentes.filter(esReal);
const pendientesQA = (p) => p.incidentes.filter((i) => i.causa === 'sitio' && !i.fin && !esReal(i));

const FALLO_AREA = {
  inicio: 'la página de inicio o el menú principal', buscador: 'el buscador', catalogo: 'la página de categoría o sus filtros',
  compra: 'el recorrido de compra (agregar al carrito, carrito o checkout)', cuenta: 'el acceso a la cuenta de cliente o a las páginas legales',
  celular: 'la vista en celular o tablet', tecnico: 'la carga de algunos archivos, enlaces o imágenes', admin: 'el panel de administración',
  contacto: 'el formulario de contacto', otro: 'una sección del sitio',
};
const FALLO_AREA_EN = {
  inicio: 'the home page or main menu', buscador: 'the search', catalogo: 'the category page or its filters',
  compra: 'the purchase journey (add to cart, cart or checkout)', cuenta: 'access to the customer account or the legal pages',
  celular: 'the phone or tablet view', tecnico: 'loading of some files, links or images', admin: 'the admin panel',
  contacto: 'the contact form', otro: 'a section of the site',
};
const listaY = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')}${L(' y ', ' and ')}${xs[xs.length - 1]}`);
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const queFallo = (i) => listaY(i.areas.map((a) => L(FALLO_AREA, FALLO_AREA_EN)[a]));
const hora = (d) => {
  if (IDIOMA === 'en') return d.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const x = partes(d);
  return `${x.hour}:${x.minute}`;
};

// Cuándo: "el 4/12, entre las 10:05 y las 13:20 h" / "desde el 4/12 a las 10:05 h".
// Una falla resuelta se cuenta desde la primera hasta la última ronda que falló, no hasta la
// ronda que pasó: GitHub saltea horarios y la siguiente ronda de las mismas pantallas puede llegar
// días después, y eso no quiere decir que la tienda haya estado fallando todo ese tiempo.
const ultimaFalla = (i) => i.ultimaFalla?.fecha || i.inicio;
const unaRonda = (i) => ultimaFalla(i) - i.inicio < 60e3;
function cuandoFallo(i) {
  if (!i.fin) return L(`desde el ${diaMes(i.inicio)} a las ${hora(i.inicio)} h`, `since ${diaMes(i.inicio)} at ${hora(i.inicio)}`);
  const u = ultimaFalla(i);
  if (unaRonda(i)) return L(`el ${diaMes(i.inicio)} a las ${hora(i.inicio)} h`, `on ${diaMes(i.inicio)} at ${hora(i.inicio)}`);
  if (diaISO(i.inicio) === diaISO(u)) {
    return L(`el ${diaMes(i.inicio)}, entre las ${hora(i.inicio)} y las ${hora(u)} h`, `on ${diaMes(i.inicio)}, between ${hora(i.inicio)} and ${hora(u)}`);
  }
  return L(`del ${diaMes(i.inicio)} (${hora(i.inicio)} h) al ${diaMes(u)} (${hora(u)} h)`, `from ${diaMes(i.inicio)} (${hora(i.inicio)}) to ${diaMes(u)} (${hora(u)})`);
}

// Dónde: agrupa las pantallas en computadora / celular / tablet.
const GRUPO_PANTALLA = Object.fromEntries(resoluciones.map((r) => [r.nombre, r.grupo]));
function dondeFallo(i) {
  if (!i.dispositivos.length) return '';
  const grupo = (d) => GRUPO_PANTALLA[d] || (/iPad|tablet/i.test(d) ? 'tablet' : /iPhone|Galaxy|Pixel|Mobile/i.test(d) ? 'celular' : 'escritorio');
  const grupos = new Set(i.dispositivos.map(grupo));
  const nombres = { escritorio: L('computadora', 'desktop'), celular: L('celular', 'mobile'), tablet: 'tablet' };
  return listaY(['escritorio', 'celular', 'tablet'].filter((g) => grupos.has(g)).map((g) => nombres[g]));
}

// La frase concreta de una falla real, para el resumen.
function fraseFalla(i) {
  const que = queFallo(i);
  const varias = i.areas.length > 1;
  const donde = dondeFallo(i) ? L(` (en ${dondeFallo(i)})`, ` (on ${dondeFallo(i)})`) : '';
  if (i.fin) {
    return L(
      `${varias ? 'Fallaron' : 'Falló'} ${que} ${cuandoFallo(i)}${donde}. Ya funciona con normalidad.`,
      `${mayuscula(que)} failed ${cuandoFallo(i)}${donde}. It is working normally again.`
    );
  }
  const confirmado = L(i.textoConfirmado, i.textoConfirmadoEn || i.textoConfirmado);
  const detalle = i.caida ? L(': la página no carga', ': the page does not load') : confirmado ? `: ${confirmado}` : '';
  return L(
    `${mayuscula(cuandoFallo(i))} falla${varias ? 'n' : ''} ${que}${donde}${detalle}. Ya está reportado y lo estamos siguiendo.`,
    `${mayuscula(cuandoFallo(i))}, ${que} ${varias ? 'are' : 'is'} failing${donde}${detalle}. It has been reported and we are following it up.`
  );
}

// Nota interna (siempre en español, para QA y los PM): qué prueba da error, desde cuándo y qué vio
// el robot. Es lo que sigue fallando sin confirmar y no va al cliente.
function notaInterna(i) {
  const previo = IDIOMA;
  IDIOMA = 'es';
  const pruebas = [...new Set([...i.tests.keys()].map((n) => n.replace(/\s*\[[^\]]+\]\s*$/, '')))];
  const motivo = ([...i.tests.values()][0] || '').replace(/\s+/g, ' ').trim();
  const corto = motivo.length > 140 ? `${motivo.slice(0, 137)}…` : motivo;
  const donde = dondeFallo(i) ? ` (en ${dondeFallo(i)})` : '';
  const nombres = pruebas.length
    ? listaY(pruebas.slice(0, 2).map((t) => `«${t}»`)) + (pruebas.length > 2 ? ` y ${pruebas.length - 2} más` : '')
    : 'Una prueba';
  const texto = `${nombres} da${pruebas.length > 1 ? 'n' : ''} error ${cuandoFallo(i)}${donde}${corto ? `: «${corto}»` : ''}. QA lo está revisando; no va en el informe al cliente hasta confirmar si es de la tienda.`;
  IDIOMA = previo;
  return texto;
}

function estadoProyecto(p) {
  const abiertos = delCliente(p).filter((i) => !i.fin);
  const resueltos = delCliente(p).filter((i) => i.fin);
  const areas = (lista) => listaY([...new Set(lista.flatMap((i) => i.areas.map((a) => nombreArea(a))))]);
  if (!p.stats.rondas) {
    return { clase: 'gris', etiqueta: L('Recién sumado', 'Just added'), resumen: L(
      'Este sitio se sumó al monitoreo esta semana. Desde la próxima, el informe incluye la semana completa de pruebas.',
      'This site joined the monitoring this week. From next week on, the report covers the full week of testing.') };
  }
  if (abiertos.length) {
    return { clase: 'rojo', etiqueta: L('Requiere atención', 'Needs attention'), resumen: fraseFalla(abiertos[0]) };
  }
  if (resueltos.length) {
    return {
      clase: 'amarillo',
      etiqueta: L('Con observaciones', 'With observations'),
      resumen: L(
        `La semana tuvo ${plural(resueltos.length, 'falla', 'fallas')} en ${areas(resueltos)}, ya ${resueltos.length === 1 ? 'solucionada' : 'solucionadas'}. Fuera de eso, todo funcionó con normalidad.`,
        `The week had ${plural(resueltos.length, 'failure', 'failures')} in ${areas(resueltos)}, already resolved. Apart from that, everything worked normally.`
      ),
    };
  }
  return { clase: 'verde', etiqueta: L('Funcionando bien', 'Working well'), resumen: L(
    'Semana sin novedades: no encontramos fallas.',
    'An uneventful week: we found no failures.') };
}

// Texto de la tarjeta de cada falla en el PDF.
function textoIncidente(inc) {
  const base = inc.areas.map((a) => textoArea(a)).join(' ');
  const donde = dondeFallo(inc) ? ` ${L('Se vio en', 'Seen on')}: ${dondeFallo(inc)}.` : '';
  const extra = !inc.fin && inc.confirmado ? L(inc.textoConfirmado, inc.textoConfirmadoEn || inc.textoConfirmado) : '';
  return `${base}${donde}${extra ? ` ${extra}` : ''}`;
}

function pantallasProbadas(p) {
  if (p.interno) return [];
  const lista = [L('Escritorio 1280×720', 'Desktop 1280×720')];
  if (p.site) lista.push('iPhone 13 (390×664)', 'iPad Mini (768×1024)');
  const tieneResoluciones = SIMULAR_RESOLUCIONES
    ? p.suites.some((s) => s.clave === 'resoluciones' && s.cantidad)
    : (p.stats.porSuite.resoluciones?.rondas || 0) > 0;
  if (tieneResoluciones) lista.push(...resoluciones.map((r) => r.nombre.replace(/^Escritorio /, L('Escritorio ', 'Desktop '))));
  return lista;
}

// ---------------------------------------------------------------------------------------------
// HTML

// Estilos con la marca Latech (ver .claude/skills/latech-brandbook/SKILL.md).
const ESTILOS = `
  * { box-sizing: border-box; }
  body { font-family: ${FUENTE}; color: ${C.tinta}; font-size: 10pt; line-height: 1.5; margin: 0; }
  .cabecera { display: flex; justify-content: space-between; align-items: center; padding-bottom: 12px; border-bottom: 1px solid ${C.grisBorde}; }
  .rotulo { font-size: 7.5pt; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: ${C.grisTexto}; }
  h1 { font-size: 28pt; line-height: 1.15; margin: 26px 0 2px; font-weight: 300; color: ${C.negro}; letter-spacing: -0.3px; }
  .acento { width: 40px; height: 3px; background: ${C.azul}; margin: 12px 0 14px; }
  h2 { font-size: 11.5pt; font-weight: 600; margin: 24px 0 8px; padding-bottom: 6px; border-bottom: 1px solid ${C.grisBorde}; page-break-after: avoid; color: ${C.negro}; }
  h2::before { content: ''; display: inline-block; width: 10px; height: 10px; border-radius: 3px; background: ${C.azul}; margin-right: 8px; vertical-align: -1px; }
  .sub { color: ${C.grisTexto}; margin: 0; }
  .estado { display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 8.5pt; font-weight: 600; }
  .verde { background: #e3f3e8; color: #1e6b3a; } .amarillo { background: #fdf1d8; color: #8a5a00; }
  .rojo { background: #fbe3e1; color: #9b2c22; } .gris { background: ${C.grisFondo}; color: #4b5363; }
  .resumen { margin: 6px 0; padding: 14px 16px; background: ${C.azulClaro}; border-left: 3px solid ${C.azul}; border-radius: 0 8px 8px 0; font-size: 10.5pt; }
  .titulo-resumen { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 1.2px; color: ${C.azul}; font-weight: 600; margin-top: 18px; }
  .cifras { display: flex; gap: 10px; margin: 14px 0 4px; }
  .cifra { flex: 1; background: ${C.grisFondo}; border-radius: 8px; padding: 12px 14px; }
  .cifra b { display: block; font-size: 20pt; font-weight: 300; color: ${C.azul}; line-height: 1.1; }
  .cifra span { font-size: 8pt; color: ${C.grisTexto}; }
  table { width: 100%; border-collapse: collapse; }
  tr { page-break-inside: avoid; }
  th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: 1px; color: ${C.grisTexto}; font-weight: 600; padding: 6px 8px; border-bottom: 1px solid ${C.grisBorde}; }
  td { padding: 8px; border-bottom: 1px solid #eceef0; vertical-align: top; }
  td.area { font-weight: 600; width: 27%; }
  td.res { width: 21%; white-space: nowrap; }
  td.num { text-align: center; width: 18%; }
  .ok { color: #1e6b3a; font-weight: 600; } .warn { color: #8a5a00; font-weight: 600; } .bad { color: #9b2c22; font-weight: 600; }
  .nota-chica { font-size: 8pt; color: ${C.grisTexto}; }
  .puntaje { display: inline-block; min-width: 38px; padding: 2px 8px; border-radius: 10px; font-weight: 600; }
  .incidente { border: 1px solid ${C.grisBorde}; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; page-break-inside: avoid; }
  .incidente .cuando { font-size: 8.5pt; color: ${C.grisTexto}; }
  .chips span { display: inline-block; background: ${C.grisFondo}; border-radius: 10px; padding: 2px 9px; margin: 2px 4px 2px 0; font-size: 8pt; }
  .nota { padding: 10px 12px; background: #fdf8ec; border: 1px solid #f1e2b8; border-radius: 8px; }
  ul.como { margin: 0; padding-left: 18px; } ul.como li { margin-bottom: 4px; }
  .pie { margin-top: 26px; padding-top: 12px; border-top: 1px solid ${C.grisBorde}; font-size: 8pt; color: ${C.grisTexto}; display: flex; align-items: center; gap: 8px; }
`;

const clasePuntaje = (n) => (n >= 90 ? 'verde' : n >= 50 ? 'amarillo' : 'rojo');
const puntaje = (n) => (typeof n === 'number' ? `<span class="puntaje ${clasePuntaje(n)}">${n}</span>` : '<span class="nota-chica">—</span>');
const segundos = (ms) => (typeof ms === 'number' ? `${(ms / 1000).toLocaleString(LOCALE(), { maximumFractionDigits: 1 })} s` : '—');

function htmlLighthouse(p) {
  const lh = p.lighthouse;
  if (!lh || (!lh.celular && !lh.escritorio)) return '';
  const c = lh.celular || {};
  const e = lh.escritorio || {};
  const fila = (titulo, clave, explicacion) => `<tr><td class="area">${titulo}<div class="nota-chica" style="font-weight:400">${explicacion}</div></td><td class="num">${puntaje(c[clave])}</td><td class="num">${puntaje(e[clave])}</td></tr>`;
  return `
    <h2>${L('Velocidad y calidad del sitio (Google Lighthouse)', 'Site speed and quality (Google Lighthouse)')}</h2>
    <table>
      <thead><tr><th>${L('Indicador (de 0 a 100)', 'Metric (0 to 100)')}</th><th style="text-align:center">${L('Celular', 'Mobile')}</th><th style="text-align:center">${L('Escritorio', 'Desktop')}</th></tr></thead>
      <tbody>
        ${fila(L('Rendimiento', 'Performance'), 'rendimiento', L('Qué tan rápido carga la página y responde al usarla.', 'How fast the page loads and responds when used.'))}
        ${fila(L('Accesibilidad', 'Accessibility'), 'accesibilidad', L('Qué tan fácil es de usar para todas las personas: contraste, textos para lectores de pantalla, navegación con teclado.', 'How easy it is for everyone to use: contrast, text for screen readers, keyboard navigation.'))}
        ${fila(L('Buenas prácticas', 'Best practices'), 'buenasPracticas', L('Si el sitio sigue las recomendaciones técnicas actuales de la web.', 'Whether the site follows current web technical recommendations.'))}
        ${fila('SEO', 'seo', L('Si Google y otros buscadores pueden leer e indexar bien la página.', 'Whether Google and other search engines can read and index the page properly.'))}
        <tr><td class="area">${L('Tiempo hasta ver el contenido principal', 'Time to show the main content')}<div class="nota-chica" style="font-weight:400">${L('Cuánto tarda en aparecer lo más importante de la página (imagen o texto principal).', 'How long it takes for the most important part of the page (main image or text) to appear.')}</div></td><td class="num"><b>${segundos(c.lcpMs)}</b></td><td class="num"><b>${segundos(e.lcpMs)}</b></td></tr>
      </tbody>
    </table>
    <p class="nota-chica">${L(
      'Medido sobre la página de inicio con Google Lighthouse, la misma herramienta de PageSpeed Insights. Es la mediana de las mediciones diarias de la semana. Verde: 90 a 100 · Amarillo: 50 a 89 · Rojo: menos de 50. En celular el puntaje siempre es más bajo, porque Google simula un teléfono de gama media con conexión móvil.',
      'Measured on the home page with Google Lighthouse, the same tool behind PageSpeed Insights. It is the median of the daily measurements of the week. Green: 90 to 100 · Yellow: 50 to 89 · Red: below 50. The mobile score is always lower, because Google simulates a mid-range phone on a mobile connection.')}</p>`;
}

function htmlSeguridad(p) {
  const s = p.seguridad;
  if (!s) return '';
  const fila = (ok, titulo, texto) => `<tr><td class="area">${titulo}</td><td>${texto}</td><td class="res">${ok === null ? `<span class="nota-chica">${L('Sin datos', 'No data')}</span>` : ok ? `<span class="ok">${L('Correcto', 'OK')}</span>` : `<span class="warn">${L('A mejorar', 'To improve')}</span>`}</td></tr>`;
  const cert = s.certificado || {};
  const vence = cert.vence ? new Date(cert.vence).toLocaleDateString(LOCALE(), IDIOMA === 'en' ? { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' } : { timeZone: TZ }) : null;
  const cab = s.cabeceras || {};
  const protecciones = [cab.hsts, cab.noSniff, cab.antiEmbebido].filter(Boolean).length;
  const est = s.estabilidadSemana || {};
  const tls = cert.tls ? ` (${esc(cert.tls.replace('TLSv', 'TLS '))})` : '';
  return `
    <h2>${L('Seguridad y estabilidad', 'Security and stability')}</h2>
    <table><thead><tr><th>${L('Control', 'Check')}</th><th>${L('Qué revisamos', 'What we check')}</th><th>${L('Resultado', 'Result')}</th></tr></thead><tbody>
      ${fila(cert.valido ? (cert.dias === null || cert.dias > 14) : false, L('Certificado de seguridad', 'Security certificate'), L(
        `El «candado» del navegador: la conexión está cifrada${tls} y el certificado es válido${vence ? ` hasta el ${esc(vence)}` : ''}.`,
        `The browser “padlock”: the connection is encrypted${tls} and the certificate is valid${vence ? ` until ${esc(vence)}` : ''}.`))}
      ${fila(s.httpsForzado, L('Conexión siempre segura', 'Always-secure connection'), L(
        'Quien entra por una dirección sin «s» (http) es llevado automáticamente a la segura (https).',
        'Anyone entering through an address without the “s” (http) is automatically taken to the secure one (https).'))}
      ${fila(protecciones === 3, L('Protecciones del navegador', 'Browser protections'), L(
        `El sitio le pide al navegador usar siempre conexión segura, no dejar que otras páginas lo muestren adentro y no interpretar archivos de forma insegura (${protecciones} de 3 activas).`,
        `The site tells the browser to always use a secure connection, not to let other pages display it inside them, and not to interpret files unsafely (${protecciones} of 3 active).`))}
      ${fila(!(s.archivosExpuestos || []).length, L('Archivos internos protegidos', 'Internal files protected'), L(
        'No hay archivos de configuración del servidor a la vista del público.',
        'No server configuration files are publicly exposed.'))}
      ${fila(!s.contenidoMixto, L('Todo el contenido por conexión segura', 'All content over a secure connection'), L(
        'Imágenes y programas de la página se cargan por conexión cifrada.',
        'Images and scripts on the page are loaded over an encrypted connection.'))}
      ${fila(est.visitas ? est.errores === 0 : null, L('Estabilidad del servidor', 'Server stability'), est.visitas
        ? L(`En ${est.visitas} visitas de control durante la semana, el sitio respondió en promedio en ${segundos(est.promedioMs)}${est.errores ? `, con ${est.errores} respuestas con error` : ', sin errores'}.`,
          `In ${est.visitas} check visits during the week, the site responded in ${segundos(est.promedioMs)} on average${est.errores ? `, with ${est.errores} error responses` : ', with no errors'}.`)
        : L('Sin mediciones esta semana.', 'No measurements this week.'))}
    </tbody></table>
    <p class="nota-chica">${L(
      'Son controles pasivos, como los que hace un navegador al visitar el sitio: no se realizan ataques ni pruebas de carga, para no afectar a los compradores reales.',
      'These are passive checks, like the ones a browser makes when visiting the site: no attacks or load tests are run, so real shoppers are not affected.')}</p>`;
}

function htmlComoProbamos(p) {
  const tienda = p.site ? p.site.ecommerce !== false : !p.interno;
  if (IDIOMA === 'en') {
    return `
    <h2>How we test</h2>
    <ul class="como">
      <li>A robot browses the site the way a customer would: it comes in, navigates the menu${tienda ? ', searches for products, uses the filters, opens product pages, adds to cart and goes all the way to the payment page' : ', opens each section and checks the contact form'}. <b>It never completes a purchase or submits forms.</b></li>
      <li>The journey is repeated several times a day, every day, on computers, phones and tablets of different sizes.</li>
      <li>If a test fails, it is repeated a few minutes later to rule out a momentary internet outage. If it is confirmed, the team is alerted instantly.</li>
      <li>Once a day we measure speed with Google Lighthouse and review the site’s basic security.</li>
    </ul>`;
  }
  return `
    <h2>Cómo hacemos las pruebas</h2>
    <ul class="como">
      <li>Un robot recorre el sitio como lo haría un cliente: entra, navega el menú${tienda ? ', busca productos, usa los filtros, abre fichas de producto, agrega al carrito y llega hasta la página de pago' : ', abre cada sección y revisa el formulario de contacto'}. <b>Nunca completa una compra ni envía formularios.</b></li>
      <li>El recorrido se repite varias veces por día, todos los días, en computadoras, celulares y tablets de distintos tamaños.</li>
      <li>Si una prueba falla, se repite a los pocos minutos para descartar un corte momentáneo de internet. Si se confirma, el equipo recibe un aviso al instante.</li>
      <li>Una vez por día medimos la velocidad con Google Lighthouse y revisamos la seguridad básica del sitio.</li>
    </ul>`;
}

function htmlProyecto(p, rango) {
  const est = estadoProyecto(p);
  const porArea = (clave) => delCliente(p).filter((i) => i.areas.includes(clave));
  // Las filas de las tiendas se arman de nuevo para que salgan en el idioma del informe.
  const revisamos = p.site ? revisamosTienda(p.site) : (IDIOMA === 'en' && p.revisamosEn) || p.revisamos;
  const filas = revisamos.map(([clave, titulo, texto, fijo]) => {
    let res = `<span class="ok">${L('Sin problemas', 'No issues')}</span>`;
    if (fijo) res = `<span style="color:#4b5363;font-weight:600">${esc(fijo)}</span>`;
    else if (!p.stats.rondas) res = `<span style="color:#4b5363">${L('Desde la próxima semana', 'From next week')}</span>`;
    else {
      const incs = porArea(clave);
      if (incs.some((i) => !i.fin)) res = `<span class="bad">${L('Con fallas', 'Failing')}</span>`;
      else if (incs.length) res = `<span class="warn">${L(`${plural(incs.length, 'falla', 'fallas')}, ${incs.length === 1 ? 'solucionada' : 'solucionadas'}`, `${plural(incs.length, 'failure', 'failures')}, resolved`)}</span>`;
    }
    return `<tr><td class="area">${esc(titulo)}</td><td>${esc(texto)}</td><td class="res">${res}</td></tr>`;
  }).join('');

  const incidentes = delCliente(p).length
    ? delCliente(p).map((i) => `
      <div class="incidente">
        <div><b>${esc(i.areas.map((a) => nombreArea(a)[0].toUpperCase() + nombreArea(a).slice(1)).join(yy()))}</b></div>
        <div class="cuando">${L('Detectado', 'Detected')}: ${esc(fechaHora(i.inicio))} · ${i.fin ? `${unaRonda(i) ? '' : `${L('Última falla', 'Last failure')}: ${esc(fechaHora(ultimaFalla(i)))} · `}<span class="ok">${L('Ya funciona con normalidad', 'Working normally again')}</span>` : `<span class="bad">${L('Sigue fallando al cierre del informe', 'Still failing when this report was closed')}</span>`}</div>
        <div style="margin-top:4px">${esc(textoIncidente(i))}</div>
      </div>`).join('')
    : `<p>${L('No hubo fallas en la semana.', 'There were no failures this week.')}</p>`;

  const pantallas = pantallasProbadas(p);
  const pctOk = p.stats.rondas ? Math.round((1 - delCliente(p).reduce((n, i) => n + i.corridas.length, 0) / p.stats.rondas) * 1000) / 10 : null;
  const nota = (IDIOMA === 'en' && (cfg.notasEn || {})[p.id]) || p.nota;

  return `<!doctype html><html lang="${L('es', 'en')}"><head><meta charset="utf-8"><title>${L('Informe semanal', 'Weekly report')} · ${esc(p.nombre)}</title>${FUENTE_LINK}<style>${ESTILOS}</style></head><body>
    <div class="cabecera">${logoSvg('logo-completo-azul', 24)}<span class="rotulo">${L('Informe semanal de QA', 'Weekly QA report')}</span></div>
    <h1>${esc(p.nombre)}</h1>
    <p class="sub">${esc(p.url)}</p>
    <div class="acento"></div>
    <p class="sub">${L(`Semana del ${esc(diaMes(rango.desde))} al ${esc(diaMes(rango.hasta))}`, `Week of ${esc(diaMes(rango.desde))} to ${esc(diaMes(rango.hasta))}`)} · <span class="estado ${est.clase}">${esc(est.etiqueta)}</span></p>

    <div class="titulo-resumen">${L('Resumen', 'Summary')}</div>
    <div class="resumen">${esc(resumenEjecutivo(p).texto)}</div>

    <div class="cifras">
      <div class="cifra"><b>${p.stats.rondas.toLocaleString(LOCALE())}</b><span>${L('rondas de prueba en la semana', 'test rounds this week')}</span></div>
      <div class="cifra"><b>${p.stats.pruebas.toLocaleString(LOCALE())}</b><span>${L('pruebas individuales realizadas', 'individual tests run')}</span></div>
      <div class="cifra"><b>${pctOk === null ? '—' : `${pctOk.toLocaleString(LOCALE())}%`}</b><span>${L('de las rondas sin fallas', 'of rounds with no failures')}</span></div>
      ${pantallas.length ? `<div class="cifra"><b>${pantallas.length}</b><span>${L('tamaños de pantalla y dispositivos', 'screen sizes and devices')}</span></div>` : ''}
    </div>

    ${htmlComoProbamos(p)}

    <h2>${L('Qué revisamos y cómo salió', 'What we checked and how it went')}</h2>
    <table><thead><tr><th>${L('Área', 'Area')}</th><th>${L('Qué verificamos', 'What we verify')}</th><th>${L('Resultado', 'Result')}</th></tr></thead><tbody>${filas}</tbody></table>

    ${pantallas.length ? `<h2>${L('Pantallas y dispositivos', 'Screens and devices')}</h2><div class="chips">${pantallas.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}

    ${htmlLighthouse(p)}

    ${htmlSeguridad(p)}

    <h2>${L('Novedades de la semana', 'This week’s updates')}</h2>
    ${incidentes}

    ${nota ? `<h2>${L('Para tener en cuenta', 'Please note')}</h2><div class="nota">${esc(nota)}</div>` : ''}

    <div class="pie">${logoSvg('isologo-azul', 14)}<span>${esc(firma())} · latechfactory.com</span></div>
  </body></html>`;
}

// Resumen corto de cada proyecto (arriba del PDF, en Slack y en el mail): qué pasó en la tienda,
// solo fallas reales y dichas en concreto (fraseFalla), más todas las mediciones de la semana.
function resumenEjecutivo(p) {
  const est = estadoProyecto(p);
  const frases = [];
  const sitio = p.site?.ecommerce === false || !p.site ? L('el sitio', 'the site') : L('la tienda', 'the store');
  if (!p.stats.rondas) {
    frases.push(est.resumen);
  } else {
    const reales = delCliente(p);
    const pruebas = p.stats.pruebas.toLocaleString(LOCALE());
    frases.push(
      reales.length
        ? L(`Esta semana hicimos ${pruebas} pruebas automáticas sobre ${sitio}.`, `This week we ran ${pruebas} automated tests on ${sitio}.`)
        : L(`Esta semana hicimos ${pruebas} pruebas automáticas sobre ${sitio} y no encontramos fallas.`, `This week we ran ${pruebas} automated tests on ${sitio} and found no failures.`)
    );
    const pantallas = pantallasProbadas(p).length;
    if (pantallas > 3) frases.push(L(`Se probó en computadoras, celulares y tablets (${pantallas} tamaños de pantalla).`, `It was tested on computers, phones and tablets (${pantallas} screen sizes).`));
    else if (pantallas > 1) frases.push(L('Se probó en computadora, celular y tablet.', 'It was tested on a computer, a phone and a tablet.'));
    for (const i of reales.filter((x) => !x.fin)) frases.push(fraseFalla(i));
    for (const i of reales.filter((x) => x.fin)) frases.push(fraseFalla(i));
  }
  frases.push(...medicionesTexto(p));
  return { est, texto: frases.join(' ') };
}

// Todas las mediciones de la semana en texto corto: Lighthouse completo (celular / computadora),
// tiempo hasta ver el contenido, controles de seguridad, certificado y respuesta del servidor.
function medicionesTexto(p) {
  const frases = [];
  const lh = p.lighthouse;
  const c = lh?.celular || {};
  const e = lh?.escritorio || {};
  const par = (k) => {
    const v = [c[k], e[k]].map((n) => (typeof n === 'number' ? n : '—'));
    return v.join(' / ');
  };
  if (lh && (c.rendimiento != null || e.rendimiento != null)) {
    const lcp = c.lcpMs != null || e.lcpMs != null
      ? L(`; el contenido principal aparece en ${segundos(c.lcpMs)} / ${segundos(e.lcpMs)}`, `; the main content shows up in ${segundos(c.lcpMs)} / ${segundos(e.lcpMs)}`)
      : '';
    frases.push(L(
      `Google Lighthouse (celular / computadora, de 0 a 100): rendimiento ${par('rendimiento')}, accesibilidad ${par('accesibilidad')}, buenas prácticas ${par('buenasPracticas')} y SEO ${par('seo')}${lcp}.`,
      `Google Lighthouse (mobile / desktop, 0 to 100): performance ${par('rendimiento')}, accessibility ${par('accesibilidad')}, best practices ${par('buenasPracticas')} and SEO ${par('seo')}${lcp}.`
    ));
  }
  const s = p.seguridad;
  if (s?.certificado) {
    const cab = s.cabeceras || {};
    const controles = [s.certificado.valido, s.httpsForzado, cab.hsts && cab.noSniff && cab.antiEmbebido, !(s.archivosExpuestos || []).length, !s.contenidoMixto];
    const ok = controles.filter(Boolean).length;
    const vence = s.certificado.vence
      ? new Date(s.certificado.vence).toLocaleDateString(LOCALE(), IDIOMA === 'en' ? { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric' } : { timeZone: TZ })
      : '';
    const cert = s.certificado.valido
      ? (vence ? L(`, certificado vigente hasta el ${vence}`, `, certificate valid until ${vence}`) : L(', certificado vigente', ', valid certificate'))
      : L(', certificado vencido o inválido', ', certificate expired or invalid');
    frases.push(L(
      `Seguridad: ${ok} de ${controles.length} controles correctos${cert}.`,
      `Security: ${ok} of ${controles.length} checks passed${cert}.`));
    const est = s.estabilidadSemana || {};
    if (est.visitas) {
      frases.push(L(
        `Servidor: respondió en ${segundos(est.promedioMs)} promedio en ${est.visitas} visitas de control${est.errores ? `, con ${plural(est.errores, 'respuesta', 'respuestas')} con error` : ', sin errores'}.`,
        `Server: responded in ${segundos(est.promedioMs)} on average over ${est.visitas} check visits${est.errores ? `, with ${est.errores} error ${est.errores === 1 ? 'response' : 'responses'}` : ', with no errors'}.`));
    }
  }
  return frases;
}

const ESTADO_INLINE = {
  verde: 'background:#e3f3e8;color:#1e6b3a',
  amarillo: 'background:#fdf1d8;color:#8a5a00',
  rojo: 'background:#fbe3e1;color:#9b2c22',
  gris: 'background:#F5F5F5;color:#4b5363',
};

function htmlInterno(lista, rango, pdfs, logo) {
  const orden = { rojo: 0, amarillo: 1, verde: 2, gris: 3 };
  const filas = lista
    .map((p) => ({ p, ...resumenEjecutivo(p) }))
    .sort((a, b) => orden[a.est.clase] - orden[b.est.clase]);
  const conNovedades = filas.filter((f) => f.est.clase === 'rojo' || f.est.clase === 'amarillo');
  const intro = conNovedades.length
    ? `${plural(filas.length - conNovedades.length, 'proyecto funcionó', 'proyectos funcionaron')} bien toda la semana y ${conNovedades.length === 1 ? 'uno tiene observaciones' : `${conNovedades.length} tienen observaciones`}: ${conNovedades.map((f) => f.p.nombre).join(', ')}.`
    : 'Todos los proyectos funcionaron bien toda la semana.';
  const notas = filas.flatMap(({ p }) => pendientesQA(p).map((i) => ({ p, texto: notaInterna(i) })));
  const notasQA = notas.length
    ? `<p style="margin:0 0 6px;font-size:13px;color:${C.grisTexto}"><b>Notas internas de QA</b> (no van en los informes a clientes):</p><ul style="margin:0 0 12px;padding-left:18px;font-size:13px;color:${C.grisTexto}">${notas.map((n) => `<li><b>${esc(n.p.nombre)}:</b> ${esc(n.texto)}</li>`).join('')}</ul>`
    : '';

  const bloques = filas.map(({ p, est, texto }) => `
    <tr>
      <td style="padding:12px 12px 12px 0;border-bottom:1px solid #eceef0;vertical-align:top;width:30%">
        <b style="color:${C.negro}">${esc(p.nombre)}</b><br><span style="display:inline-block;margin-top:5px;padding:2px 9px;border-radius:10px;font-size:11px;font-weight:600;${ESTADO_INLINE[est.clase]}">${esc(est.etiqueta)}</span>
      </td>
      <td style="padding:12px 0;border-bottom:1px solid #eceef0;vertical-align:top;color:${C.tinta}">${esc(texto)}</td>
    </tr>`).join('');

  // Mail: estilos en línea (varios programas de correo ignoran <style>) y logo en PNG.
  const f = `font-family:${FUENTE}`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">${FUENTE_LINK}<style>${ESTILOS}</style></head>
  <body style="margin:0;padding:0;background:${C.grisFondo}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.grisFondo}"><tr><td align="center" style="padding:24px 12px">
  <table role="presentation" width="680" cellpadding="0" cellspacing="0" style="max-width:680px;width:100%;background:${C.blanco};border-radius:10px;${f};color:${C.tinta};font-size:14px;line-height:1.55">
    <tr><td style="padding:24px 28px 18px;border-bottom:1px solid ${C.grisBorde}">
      <img src="${logo.src}" alt="LATECH" width="${logo.ancho}" height="${logo.alto}" style="display:block;border:0">
    </td></tr>
    <tr><td style="padding:26px 28px 6px">
      <div style="${f};font-size:11px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:${C.azul}">Informe semanal de QA</div>
      <div style="${f};font-size:26px;font-weight:300;color:${C.negro};line-height:1.2;margin-top:6px">Semana del ${esc(diaMes(rango.desde))} al ${esc(diaMes(rango.hasta))}</div>
      <div style="width:40px;height:3px;background:${C.azul};margin:14px 0 4px"></div>
    </td></tr>
    <tr><td style="padding:10px 28px 0">
      <p style="margin:0 0 12px">Hola,</p>
      <p style="margin:0 0 12px">Este es el resumen de QA de todos los proyectos retainer de la semana del ${esc(diaMes(rango.desde))} al ${esc(diaMes(rango.hasta))}. ${esc(intro)}</p>
      ${notasQA}
      <p style="margin:0 0 12px">Abajo va lo principal de cada proyecto. El informe completo de cada uno va adjunto en PDF (${pdfs.length} en total). A cada cliente se le reenvía solo su PDF: este mail tiene el resumen de todos los proyectos.</p>
    </td></tr>
    <tr><td style="padding:4px 28px 8px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px">
        <tr>
          <th align="left" style="${f};padding:8px 12px 8px 0;border-bottom:1px solid ${C.grisBorde};font-size:10px;letter-spacing:1px;text-transform:uppercase;color:${C.grisTexto};font-weight:600">Proyecto</th>
          <th align="left" style="${f};padding:8px 0;border-bottom:1px solid ${C.grisBorde};font-size:10px;letter-spacing:1px;text-transform:uppercase;color:${C.grisTexto};font-weight:600">Resumen</th>
        </tr>
        ${bloques}
      </table>
    </td></tr>
    <tr><td style="padding:18px 28px 26px">
      <p style="margin:0">Saludos,<br>${esc(FIRMA)}</p>
    </td></tr>
    <tr><td style="padding:14px 28px;border-top:1px solid ${C.grisBorde};font-size:11px;color:${C.grisTexto}">LATECH · <a href="https://latechfactory.com" style="color:${C.azul};text-decoration:none">latechfactory.com</a></td></tr>
  </table>
  </td></tr></table>
  </body></html>`;
}

// ---------------------------------------------------------------------------------------------

const nombreArchivo = (p) => p.nombre.replace(/[^\w\sáéíóúñÁÉÍÓÚÑ+.-]/g, '');

// Arma el PDF de un proyecto en el idioma actual (IDIOMA) y devuelve su ruta.
async function generarPdf(page, p, rango, base) {
  const html = htmlProyecto(p, rango);
  fs.writeFileSync(path.join(SALIDA, `${base}.html`), html);
  await page.setContent(html, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => page.setContent(html, { waitUntil: 'load' }));
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  const destino = path.join(SALIDA, `${base}.pdf`);
  await page.pdf({
    path: destino,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: `<div style="width:100%;padding:0 15mm;font-family:Helvetica,Arial,sans-serif;font-size:7pt;color:${C.grisTexto};display:flex;justify-content:space-between;align-items:center"><span style="display:flex;align-items:center;gap:5px">${logoSvg('isologo-azul', 9)}LATECH · ${esc(p.nombre)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '14mm', bottom: '18mm', left: '15mm', right: '15mm' },
  });
  return destino;
}

// ---------------------------------------------------------------------------------------------
// Slack: informe a clientes por proyecto, en el canal de los PM

// Slack interpreta &, < y > como marcado propio.
const slackEsc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function slack(metodo, campos) {
  for (let intento = 0; intento < 5; intento++) {
    const r = await fetch(`https://slack.com/api/${metodo}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`, 'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8' },
      body: new URLSearchParams(campos),
    });
    if (r.status === 429) {
      await sleep((Number(r.headers.get('retry-after')) || 5) * 1000);
      continue;
    }
    const d = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
    if (d.ok) return d;
    if (d.error === 'ratelimited') {
      await sleep(5000);
      continue;
    }
    throw new Error(`Slack respondió «${d.error}» en ${metodo}`);
  }
  throw new Error(`Slack no respondió en ${metodo}`);
}

// Sube un PDF al canal con el mensaje como comentario (API de subida de archivos de Slack).
async function subirPdfSlack(canal, archivo, titulo, comentario) {
  const datos = fs.readFileSync(archivo);
  const { upload_url: url, file_id: id } = await slack('files.getUploadURLExternal', { filename: path.basename(archivo), length: String(datos.length) });
  const r = await fetch(url, { method: 'POST', body: datos });
  if (!r.ok) throw new Error(`Slack rechazó la subida de ${path.basename(archivo)} (HTTP ${r.status})`);
  await slack('files.completeUploadExternal', { files: JSON.stringify([{ id, title: titulo }]), channel_id: canal, initial_comment: comentario });
}

// Un mensaje de introducción para los PM (en español, con las notas internas de QA) y después uno
// por proyecto con su resumen y su PDF en el idioma del cliente, listos para reenviar. Los mensajes
// por proyecto no llevan avisos internos: son exactamente lo que ve el cliente.
async function informeSlack(lista, rango) {
  const canal = process.env.SLACK_CANAL;
  if (!SIN_ENVIAR && (!process.env.SLACK_BOT_TOKEN || !canal)) throw new Error('Para mandar a Slack faltan SLACK_BOT_TOKEN o SLACK_CANAL.');
  const elegidos = lista
    .filter((p) => !(cfg.slackExcluir || []).includes(p.id))
    .filter((p) => !SOLO.length || SOLO.includes(p.id))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const envios = [];
  const COLOR = { verde: '🟢', amarillo: '🟡', rojo: '🔴', gris: '⚪' };
  try {
    for (const p of elegidos) {
      IDIOMA = idiomaDe(p);
      const fecha = IDIOMA === 'en' ? diaISO(rango.hasta) : diaMes(rango.hasta).replace('/', '-');
      const pdf = await generarPdf(page, p, rango, `${L('Informe QA', 'QA Report')} ${nombreArchivo(p)} ${fecha}`);
      const { est, texto } = resumenEjecutivo(p);
      const semana = L(`Semana del ${diaMes(rango.desde)} al ${diaMes(rango.hasta)}`, `Week of ${diaMes(rango.desde)} to ${diaMes(rango.hasta)}`);
      envios.push({
        p,
        pdf,
        est,
        titulo: `${p.nombre} · ${L('Informe semanal de QA', 'Weekly QA report')} · ${semana}`,
        mensaje: `*${slackEsc(p.nombre)}* · ${COLOR[est.clase]} ${slackEsc(est.etiqueta)}\n${slackEsc(semana)}\n\n${slackEsc(texto)}`,
      });
      console.log(`  • ${p.nombre} [${IDIOMA}]: ${est.etiqueta}`);
    }
  } finally {
    IDIOMA = 'es';
    await browser.close();
  }

  const conObs = envios.filter((e) => e.est.clase === 'rojo' || e.est.clase === 'amarillo').map((e) => e.p.nombre);
  const notas = envios.flatMap((e) => pendientesQA(e.p).map((i) => `• *${slackEsc(e.p.nombre)}:* ${slackEsc(notaInterna(i))}`));
  if (!envios.length) throw new Error(`Ningún proyecto coincide con --solo ${SOLO.join(',')}`);
  const intro = SOLO.length ? [
    `✏️ *Corrección del informe semanal de QA · semana del ${diaMes(rango.desde)} al ${diaMes(rango.hasta)}*`,
    `Abajo va el informe corregido de ${slackEsc(envios.map((e) => e.p.nombre).join(', '))}. Reemplaza al que se mandó antes: reenviar este.`,
  ].join('\n') : [
    `🚨 *ATENCIÓN PM'S: REVISAR* 🚨`,
    `*Informe semanal de QA Angel & Claude · semana del ${diaMes(rango.desde)} al ${diaMes(rango.hasta)}*`,
    '',
    `Abajo va un mensaje por proyecto con su resumen y su PDF, en el idioma del cliente, listos para reenviar (${envios.length} proyectos).`,
    conObs.length ? `Con observaciones: ${slackEsc(conObs.join(', '))}. El resto funcionó bien toda la semana.` : 'Todos los proyectos funcionaron bien toda la semana.',
    notas.length ? `\nℹ️ *Notas internas de QA* (no van al cliente):\n${notas.join('\n')}` : '',
  ].join('\n').trim();
  fs.writeFileSync(path.join(SALIDA, 'slack-mensajes.md'), [intro, ...envios.map((e) => `---\n[${path.basename(e.pdf)}]\n${e.mensaje}`)].join('\n\n'));
  console.log(`Listo: ${envios.length} PDF y slack-mensajes.md en ${SALIDA}`);
  if (SIN_ENVIAR) return;

  await slack('chat.postMessage', { channel: canal, text: intro, unfurl_links: 'false' });
  const fallidos = [];
  for (const e of envios) {
    try {
      await subirPdfSlack(canal, e.pdf, e.titulo, e.mensaje);
    } catch (err) {
      fallidos.push(`${e.p.nombre} (${err.message})`);
    }
    await sleep(1500); // para que los mensajes queden en orden
  }
  if (fallidos.length === envios.length) throw new Error(`No se pudo mandar ningún informe a Slack: ${fallidos[0]}`);
  // Si fallaron algunos, no se corta: volver a correr mandaría de nuevo los que ya salieron.
  if (fallidos.length) console.log(`::warning::No se pudieron mandar a Slack: ${fallidos.join('; ')}`);
  console.log(`Slack: ${envios.length - fallidos.length} de ${envios.length} informes enviados.`);
}

async function main() {
  if (!TOKEN) throw new Error('Falta GITHUB_TOKEN (o GH_TOKEN) para leer las corridas de GitHub Actions.');
  const rango = periodo();
  console.log(`Período: ${rango.desde.toISOString()} → ${rango.hasta.toISOString()}`);

  const lista = proyectos();
  const tests = listarTests();
  // La suite multi-resolución corre un lote por ronda (ver tests/config/resoluciones.js).
  const lotes = new Set(resoluciones.map((r) => r.lote)).size || 1;
  for (const p of lista) {
    for (const su of p.suites) {
      su.cantidad = tests.filter(su.contar).length;
      if (su.clave === 'resoluciones') su.cantidad = Math.round(su.cantidad / lotes);
    }
  }

  const rondas = await recolectar(lista, rango);
  const calidad = await recolectarCalidad(rango);
  for (const p of lista) {
    p.lighthouse = calidad.lighthouse[p.id] || null;
    p.seguridad = calidad.seguridad[p.id] || null;
  }
  fs.mkdirSync(SALIDA, { recursive: true });
  if (SLACK) return informeSlack(lista, rango);

  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const pdfs = [];
  const fechaArchivo = diaMes(rango.hasta).replace('/', '-');
  for (const p of lista) {
    pdfs.push(await generarPdf(page, p, rango, `Informe QA ${nombreArchivo(p)} ${fechaArchivo}`));
    console.log(`  • ${p.nombre}: ${estadoProyecto(p).etiqueta} (${p.stats.rondas} rondas, ${p.incidentes.length} incidentes)`);
    // Detalle para el log de Actions (no va a ningún informe): cómo quedó clasificada cada falla.
    for (const i of p.incidentes) {
      const tipo = esReal(i) ? 'al cliente' : i.causa === 'sitio' ? (i.fin ? 'sitio sin sección' : 'nota interna') : i.causa;
      console.log(`      - ${diaISO(i.inicio)} ${i.areas.join('+')} → ${tipo}${i.fin ? '' : ' (abierta)'}: ${[...i.tests.keys()][0] || ''}`);
    }
  }
  // Logo para el mail en PNG (Gmail y Outlook no muestran SVG), a 3x para pantallas retina.
  const altoLogoMail = 26;
  await page.setViewportSize({ width: 1200, height: 300 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${logoSvg('logo-completo-azul', altoLogoMail * 3)}</body></html>`);
  const logoPng = path.join(SALIDA, 'logo-latech.png');
  await page.locator('svg').screenshot({ path: logoPng, omitBackground: true });
  await browser.close();

  const logoMail = { alto: altoLogoMail, ancho: Math.round(altoLogoMail * proporcion('logo-completo-azul')) };
  const interno = htmlInterno(lista, rango, pdfs, { ...logoMail, src: 'cid:logo-latech' });
  fs.writeFileSync(path.join(SALIDA, 'mail-interno.html'), htmlInterno(lista, rango, pdfs, { ...logoMail, src: 'logo-latech.png' }));
  console.log(`Listo: ${pdfs.length} PDF y mail-interno.html en ${SALIDA}`);

  if (!ENVIAR) return;
  const destinatarios = (process.env.REPORTE_DESTINATARIOS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!destinatarios.length || !process.env.MAIL_USERNAME || !process.env.MAIL_PASSWORD) {
    throw new Error('Para enviar faltan REPORTE_DESTINATARIOS, MAIL_USERNAME o MAIL_PASSWORD.');
  }
  const nodemailer = require('nodemailer');
  const transporte = nodemailer.createTransport({
    host: process.env.MAIL_HOST || 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: process.env.MAIL_USERNAME, pass: process.env.MAIL_PASSWORD },
  });
  const info = await transporte.sendMail({
    from: { name: FIRMA.split('·')[0].trim(), address: process.env.MAIL_USERNAME },
    to: destinatarios,
    subject: `Informe semanal de QA · ${diaMes(rango.desde)} al ${diaMes(rango.hasta)}`,
    html: interno,
    attachments: [
      { filename: 'logo-latech.png', path: logoPng, cid: 'logo-latech' },
      ...pdfs.map((f) => ({ filename: path.basename(f), path: f })),
    ],
  });
  console.log(`Mail enviado a ${destinatarios.length} destinatario(s): ${info.messageId}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
