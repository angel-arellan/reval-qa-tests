const { expect } = require('@playwright/test');

// Verificación anti-robots de Shopify. A las IPs de servidores (como las de GitHub Actions)
// Shopify a veces les muestra, en lugar de la página, una pantalla de verificación:
// «Just a moment...», «Verifying your connection...» o «Quick security check / Verify you
// are human». Esta última empezó a aparecer el 08-dic-2026 en la página de búsqueda de
// Adepac, Inti Tea Profesional, Sofía Sarkany y Ansilta. No es una falla de la tienda: un
// cliente real no la ve. Nunca se intenta resolver la verificación, solo se detecta.
const TITULO_VERIFICACION = /Just a moment|Verifying your connection/i;
const TEXTO_VERIFICACION = /Quick security check|Verify you are human|connection needs to be verified/i;

async function hayVerificacion(page) {
  const titulo = await page.title().catch(() => '');
  if (TITULO_VERIFICACION.test(titulo)) return true;
  // La pantalla de verificación tiene muy poco texto: se exige que la página sea corta para
  // no confundirla con una página real que mencione esas palabras.
  const texto = await page.locator('body').innerText({ timeout: 3000 }).catch(() => '');
  return texto.length < 1500 && TEXTO_VERIFICACION.test(texto);
}

// Si hay verificación, espera hasta `ms` a que se resuelva sola (a veces pasa). Devuelve true
// si sigue ahí.
async function verificacionPersiste(page, ms = 20000) {
  if (!(await hayVerificacion(page))) return false;
  const limite = Date.now() + ms;
  while (Date.now() < limite) {
    await page.waitForTimeout(2000);
    if (!(await hayVerificacion(page))) return false;
  }
  return true;
}

// Cuando Shopify no deja ver la página de búsqueda, se verifica el buscador con la búsqueda en
// vivo de la tienda (las sugerencias que aparecen mientras se escribe), que usa el mismo motor
// de búsqueda. Si la tienda no devuelve productos para el término, el test falla igual que si
// la página de resultados viniera vacía.
async function verificarBusquedaEnVivo(page, testInfo, nombre, baseUrl, termino) {
  const url = `${baseUrl}/search/suggest.json?q=${encodeURIComponent(termino)}&resources[type]=product&resources[limit]=10`;
  const respuesta = await page.request.get(url, { timeout: 20000 }).catch(() => null);
  const estado = respuesta ? respuesta.status() : 0;
  expect(
    estado !== 0 && estado !== 403 && estado !== 429,
    `Bloqueo en Resultados de Búsqueda: Shopify pidió verificación anti-robots a los servidores de prueba en ${nombre} (búsqueda en vivo: ${estado || 'sin respuesta'})`
  ).toBe(true);
  expect(estado, `La búsqueda en vivo de ${nombre} respondió con error (HTTP ${estado})`).toBeLessThan(400);
  const datos = await respuesta.json().catch(() => null);
  const productos = datos?.resources?.results?.products || [];
  expect(productos.length, `La búsqueda de «${termino}» no devolvió productos en ${nombre}`).toBeGreaterThan(0);
  testInfo.annotations.push({
    type: 'info',
    description: `Buscador de ${nombre}: Shopify pidió verificación a los servidores de prueba en la página de resultados, así que se verificó con la búsqueda en vivo: «${termino}» devolvió ${productos.length} producto(s).`,
  });
}

module.exports = { hayVerificacion, verificacionPersiste, verificarBusquedaEnVivo };
