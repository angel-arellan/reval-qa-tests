// Textos y proyectos del informe semanal de QA (.github/scripts/reporte-semanal.js).
//
// Los sitios de tests/config/sites.js entran solos al informe (un PDF por tienda). Acá solo
// van:
// - extras: proyectos que no están en sites.js (Reval y The Wellness Project, que corren en
//   .github/workflows/playwright.yml). Cada suite dice de qué workflow y job salen sus
//   resultados, y qué archivos (o prefijo de título) cuentan sus pruebas. revisamos es la
//   tabla "Qué revisamos" del PDF: [área, título, explicación]; el área une la fila con las
//   fallas de la semana (inicio, buscador, catalogo, compra, cuenta, celular, tecnico, admin).
// - notas: texto para el cliente, en lenguaje simple, sobre algo conocido de su tienda que
//   hace que una prueba esté en pausa (sites.js guarda el detalle técnico en
//   knownProductionBug; ese texto NO se manda al cliente).
// - revisamosExtra: filas extra de "Qué revisamos" para un sitio de sites.js (mismo formato).
//   Una cuarta posición opcional fija el texto del resultado (ej. 'Revisión manual') para algo
//   que no se verifica de forma automática.
// - incidentesInternos: fallas marcadas a mano como de nuestras pruebas (no salen al cliente).
// - incidentesConfirmados: fallas que siguen abiertas y QA confirmó a mano como de la tienda. Solo
//   así una falla abierta que no es una caída (la página carga, pero algo no anda) sale en el
//   informe al cliente; mientras no se confirme, queda como nota interna para QA y los PM.
//   Formato: { proyecto: 'ID', desde: 'AAAA-MM-DD', hasta?: 'AAAA-MM-DD', texto: 'qué falla, en
//   concreto y en lenguaje simple', textoEn: 'lo mismo en inglés' }.
// - excluir: ids que no deben generar PDF.
// - idiomas / notasEn / revisamosExtraEn / slackExcluir: informe a clientes por Slack (ver más
//   abajo). El mail interno sigue todo en español.

module.exports = {
  // Informe a clientes por Slack (.github/workflows/informe-clientes-slack.yml): un mensaje por
  // proyecto con su resumen y su PDF en el idioma del cliente. Los que no están acá van en
  // español. Pedido de dic-2026.
  idiomas: {
    SWISSGEAR_COM: 'en',
    SWISSGEAR_CA: 'en',
    LUSSOCLOUD: 'en',
    RBX_ACTIVE: 'en',
    STARS_HONEY: 'en',
    THREEBIRDNEST: 'en',
    COMFRT_COM: 'en',
    MACHINERY_MASTERS: 'en',
  },
  // Versión en inglés de las notas de los proyectos que van en inglés.
  notasEn: {
    LUSSOCLOUD:
      'On the product page, after choosing a size or color, the add-to-cart button stops responding because of a theme error. It has already been reported to be fixed.',
  },
  // Filas extra de "Qué revisamos" en inglés (mismo formato que revisamosExtra).
  revisamosExtraEn: {},
  // Proyectos que no se mandan por Slack (siguen en el mail interno).
  slackExcluir: ['REVAL_STG', 'LATECH_FACTORY'], // no son clientes externos (pedido del usuario, 08-dic-2026)
  // Fallas abiertas confirmadas como de la tienda (ver arriba). Ej.:
  // { proyecto: 'LUSSOCLOUD', desde: '2026-12-10', texto: 'el botón «Agregar al carrito» no responde', textoEn: 'the «Add to cart» button does not respond' }
  incidentesConfirmados: [],

  extras: [
    {
      id: 'TWP',
      nombre: 'The Wellness Project',
      url: 'https://www.thewellnessproject.com.ar',
      suites: [
        { clave: 'twp-tienda', workflow: 'playwright.yml', job: 'Storefront Theme Tests', archivos: ['theme-prod-storefront.spec.js'] },
        { clave: 'resoluciones', workflow: 'playwright-resoluciones.yml', job: 'Resoluciones - The Wellness Project', prefijo: 'TWP-' },
        {
          clave: 'reval-prod',
          workflow: 'playwright.yml',
          job: 'Production Environment Tests',
          archivos: ['reval-panel-prod.spec.js', 'reval-customer-portal-prod.spec.js'],
        },
      ],
      revisamos: [
        ['inicio', 'Página de inicio y menú', 'La tienda carga sin errores, se ven el logo y el pie de página y el menú lleva a las secciones.'],
        ['buscador', 'Buscador', 'Buscar un producto devuelve resultados.'],
        ['catalogo', 'Catálogo', 'Las categorías muestran productos.'],
        ['compra', 'Producto, carrito y checkout', 'Se agrega un producto en compra única y en suscripción, se revisa el carrito y se llega hasta la página de pago, sin comprar.'],
        ['cuenta', 'Cuenta de cliente', 'El ingreso a la cuenta y las secciones de pedidos, perfil y suscripciones cargan correctamente.'],
        ['cuenta', 'Páginas legales', 'Términos y condiciones y política de privacidad están accesibles.'],
        ['admin', 'Panel de suscripciones (Reval)', 'Entramos a Reval con una clave de solo lectura y revisamos los datos de cada módulo: inicio, suscripciones, clientes, pedidos, planes, cajas y configuración.'],
      ],
    },
    {
      id: 'REVAL_STG',
      nombre: 'Reval (entorno de pruebas)',
      url: 'Tienda de prueba mp-subscriptions',
      interno: true,
      suites: [
        {
          clave: 'reval-stg',
          workflow: 'playwright.yml',
          job: 'Staging Environment Tests',
          archivos: ['reval-panel-stg.spec.js', 'reval-customer-portal-stg.spec.js', 'reval-storefront-stg.spec.js'],
        },
      ],
      revisamos: [
        ['compra', 'Compra con suscripción', 'En la tienda de prueba nos suscribimos a un producto, revisamos el carrito de suscripciones, llegamos al checkout de Reval con su formulario completo y volvemos: el carrito tiene que seguir intacto. Nunca se paga.'],
        ['compra', 'Compra única', 'Agregamos un producto sin suscripción, llegamos al checkout de Shopify y volvemos al carrito.'],
        ['celular', 'Desde el celular', 'El mismo recorrido de suscripción hasta el checkout y vuelta, en un iPhone.'],
        ['cuenta', 'Portal del suscriptor', 'Pedidos, suscripciones, perfil y páginas legales del portal cargan correctamente.'],
        ['admin', 'Panel de administración', 'Entramos a Reval con una clave de solo lectura y revisamos los datos de cada módulo: inicio (métricas), suscripciones, clientes, pedidos, planes, cajas y configuración de la tienda. Las 14 pantallas del panel se recorren además con sesión en cada QA manual.'],
      ],
    },
  ],

  notas: {
    // Solo temas de la tienda que le sirven al cliente, sin hablar de cómo funcionan las pruebas.
    LUSSOCLOUD:
      'En la ficha de producto, después de elegir talle o color, el botón para agregar al carrito deja de responder por un error del tema. Ya está reportado para corregir.',
    ADEPAC:
      'El botón «Comprar» de la ficha de producto lleva a la publicación de Mercado Libre en lugar de agregar al carrito de la tienda. Si es intencional, no hace falta ningún cambio.',
    INTI_TEA_PROFESIONAL:
      'Al ser una tienda mayorista, los precios y la compra solo se ven con una cuenta aprobada, así que el carrito y el checkout no se prueban como visitante.',
  },

  revisamosExtra: {
    LATECH_FACTORY: [
      ['inicio', 'Todas las páginas', 'Todas las páginas del sitio (servicios, casos, blog, nosotros, empleos y contacto) responden sin errores.'],
      ['inicio', 'Menú, casos y blog', 'Cada opción del menú lleva a su sección, y se abren un caso de éxito y un artículo del blog sin imágenes rotas.'],
      ['contacto', 'Formulario de contacto', 'El formulario está visible y habilitado, con su botón de envío. Nunca se completa ni se envía.'],
    ],
  },

  // Fallas que el equipo ya confirmó que son de nuestras pruebas (ej. el sitio cambió el diseño y
  // todavía no se actualizó la prueba), para que no salgan en el informe aunque sigan abiertas.
  // { proyecto: '<id>', desde: 'AAAA-MM-DD', hasta: 'AAAA-MM-DD' (opcional), motivo: '...' }
  incidentesInternos: [
    // El menú mobile sí abría: la prueba no lo detectaba (menú de <label> y banner de cookies
    // encima desde los servidores de GitHub). Arreglado en la prueba el 27-dic (PR #14).
    { proyecto: 'THREEBIRDNEST', desde: '2026-12-23', hasta: '2026-12-27', motivo: 'prueba del menú mobile no detectaba el menú abierto (PR #14)' },
    // Se archivaron los planes de la tienda de prueba (sin productos con suscripción): no es una
    // falla de Reval. La prueba se ajustó el 24 y el 27-dic (PR #12 y #14).
    { proyecto: 'REVAL_STG', desde: '2026-12-23', hasta: '2026-12-28', motivo: 'planes de staging archivados; prueba ajustada (PR #12 y #14)' },
  ],

  // Nombre que muestra el informe cuando no debe ser el `name` de sites.js. El `name` sigue
  // igual porque arma los nombres de los jobs de GitHub, y el informe los busca por ese nombre.
  nombres: {
    LATECH_FACTORY: 'Web LATECH', // La marca es LATECH, no «Latech Factory» (pedido del CEO, nov-2026).
  },

  excluir: [],
};
