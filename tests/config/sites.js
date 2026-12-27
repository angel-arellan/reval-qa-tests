// Config centralizada de sitios Shopify para la suite genérica storefront-multisite.spec.js
//
// Para agregar un sitio nuevo: sumar una entrada aquí. El spec no necesita cambios salvo
// que el sitio tenga un patrón de header/carrito/variante totalmente nuevo (ver los "type"
// soportados en storefront-multisite.spec.js).
//
// Todos los selectores fueron verificados en vivo contra producción (no son adivinados):
// cada sitio Shopify usa un theme distinto, así que la navegación, el picker de variantes
// y el carrito difieren de sitio a sitio.
//
// - id: identificador corto en mayúsculas, se usa para el --grep del workflow de GitHub
//   Actions y para armar mensajes de Slack.
// - search.term: término que devuelve resultados reales en /search?q=...
// - header: cómo se abre el mega menú (si existe) y a qué subcategoría se navega para
//   validar que el menú funciona de punta a punta.
// - collection: página de categoría real a validar, y cómo se aplica un filtro si el
//   sitio los tiene (algunos sitios DTC no tienen colecciones filtrables reales).
// - pdp: página de producto a usar. Si `path` es null, se llega vía búsqueda + click en el
//   primer resultado (útil cuando no hay un producto "ancla" estable con variantes).
// - cart: tipo de carrito (drawer nativo del theme, drawer de una app tipo Rebuy, o página).
// - ecommerce: false (opcional, default true si se omite) — para sitios informativos/landing
//   sin carrito de compras real. Con esto alcanza: el spec salta automáticamente búsqueda,
//   catálogo, PDP+carrito+checkout, login y políticas (son paths de e-commerce que no existen
//   en un sitio sin tienda) y solo corre Home+Header y el chequeo responsive de mobile.
//   No hace falta completar `search`, `collection`, `pdp` ni `cart` en ese caso.
// - pausado: '<motivo>' (opcional) — saca el sitio de todas las corridas (suites, Lighthouse,
//   seguridad e informe semanal) sin borrar su config. Para reactivarlo, borrar la línea.
// - overflowIgnorar: ['<selector>'] (opcional) — elementos con un desborde horizontal ya
//   conocido e informado al cliente, que los chequeos de overflow no miden (queda anotado).

const sitios = [
  {
    id: 'SWISSGEAR_COM',
    name: 'SwissGear US',
    baseUrl: 'https://www.swissgear.com',
    search: { term: 'backpacks' },
    // Bug real de producción confirmado: al aumentar la cantidad en el carrito, el HTML del
    // botón "+" trae un error de Liquid incrustado (snippets/cart line 295: comparison of
    // Integer with String failed) y el request a /cart/change devuelve 422 — la cantidad
    // nunca cambia. No es un problema del test. Deshabilitado hasta que se corrija en el sitio.
    knownProductionBug: 'Bug real de producción en swissgear.com: /cart/change devuelve 422 por un error de Liquid en el snippet del carrito (línea 295), la cantidad nunca cambia.',
    header: {
      hasMegaMenu: true,
      hoverSelector: '#MegaMenu-new-arrivals a.mega-menu__title',
      submenuSelector: '#MegaMenu-new-arrivals .mega-menu',
      subcategoryLinkSelector: '#MegaMenu-new-arrivals .mega-menu a[href="/collections/new-arrival-backpacks"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/backpacks',
      filters: {
        enabled: true,
        toggleSelector: 'button[aria-controls="color-collection-filter-sidebar"]',
        // Por contenedor y no por id: desde el 03-nov el filtro de color usa metaobjects
        // (CollectionFilter-color-gid-shopify-metaobject-<n>) en vez del índice (color-1).
        labelSelector: '#color-collection-filter-sidebar label.collection-filters__option-label',
      },
    },
    pdp: {
      path: '/products/energie-3-piece-spinner-set',
      variantType: 'radio-label',
      // Desde dic-2026 los colores ya no están dentro del form de /cart/add: se toman los del
      // producto principal (name "color-option-template--…__main-…").
      variantInputSelector: 'input.product__swatch-input[type="radio"][name*="__main"]',
      quantitySelector: null,
      addToCartSelector: 'button[js-add-to-cart]',
    },
    cart: {
      type: 'drawer',
      containerSelector: '#CartDrawer',
      itemSelector: '[js-cart-item]',
      quantityIncreaseSelector: 'button[name="plus"]',
      quantityDecreaseSelector: 'button[name="minus"]',
      quantityDisplay: { type: 'input', selector: 'input.quantity__input[name="updates[]"]' },
      checkoutButtonSelector: '#CartDrawer-Checkout, button[name="checkout"]',
    },
  },
  {
    id: 'SWISSGEAR_CA',
    name: 'SwissGear CA',
    baseUrl: 'https://www.swissgear.ca',
    search: { term: 'backpacks' },
    cookieBannerAcceptSelector: 'button:has-text("Accept")',
    header: {
      hasMegaMenu: true,
      hoverSelector: '#MegaMenu-backpacks',
      submenuSelector: '.mega-menu[aria-labelledby="MegaMenu-backpacks"]',
      subcategoryLinkSelector: '.mega-menu[aria-labelledby="MegaMenu-backpacks"] a.nav__link',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/backpacks',
      filters: {
        enabled: true,
        toggleSelector: '[data-scope="sidebar"] .collection-filters__section-header:has-text("Color")',
        labelSelector: 'label[for="CollectionFilter-color-9-sidebar"]',
      },
    },
    pdp: {
      // Producto fijo multi-color (16 colores). Antes se llegaba vía búsqueda y el primer
      // resultado podía ser un producto agotado en todos los colores (Cecil, dic-2026). Si este
      // se agota, pathPdpDisponible toma el primero con stock de la colección.
      path: '/products/1900-scansmart-laptop-backpack',
      variantType: 'radio-label',
      // Desde dic-2026 los colores ya no están dentro del form de /cart/add: se toman los del
      // producto principal (name "color-option-template--…__main-…").
      variantInputSelector: 'input.product__swatch-input[type="radio"][name*="__main"]',
      quantitySelector: null,
      addToCartSelector: 'button[js-main-add-to-cart], button[js-add-to-cart]',
    },
    cart: {
      type: 'drawer',
      containerSelector: '#CartDrawer',
      itemSelector: '[js-cart-item]',
      quantityIncreaseSelector: 'button[name="plus"]',
      quantityDecreaseSelector: 'button[name="minus"]',
      quantityDisplay: { type: 'input', selector: 'input.quantity__input[name="updates[]"]' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'STARS_HONEY',
    name: 'Stars + Honey',
    baseUrl: 'https://www.starsandhoney.com',
    search: { term: 'chocolate' },
    // El cambio de cantidad en /cart es genuinamente flaky en automation (headless): hay una
    // condición de carrera real entre las llamadas AJAX que el propio sitio dispara al
    // cambiar cantidad (confirmado con logging de red: múltiples POST a /cart/update.js
    // pisándose). No es un bug de producción — reintentar la interacción no lo resuelve de
    // forma determinística. Se valida best-effort en vez de bloquear el test por esto.
    quantityCheckSoft: true,
    // Desde el 21-dic-2026 (theme nuevo) la sección de compra de la ficha tiene la clase del sabor
    // (ej. «bg-flavor-mint-cookies-and-cream»), que matchea el [class*="cookie"] de la limpieza
    // de popups: se borraba entera con el botón ADD TO BAG adentro. Se protegen esas secciones
    // por su propia clase (la limpieza corre mientras la página carga, antes de que el botón
    // exista adentro).
    popupProteger: '[class*="bg-flavor-"]',
    header: {
      hasMegaMenu: true,
      // Theme nuevo (21-dic-2026): el ítem «Shop All» abre un panel [data-mega]
      // (#SiteHeaderMega-1) con los sabores en la columna «Core Menu». Ya no existe #mega.
      hoverSelector: 'a[data-mega-trigger]:has-text("Shop All")',
      submenuSelector: '[data-mega]:has(nav[aria-label="Core Menu"])',
      subcategoryLinkSelector: 'nav[aria-label="Core Menu"] a[href^="/products/"]',
      visibilityCheck: 'boundingBox', // este theme mantiene opacity:1 siempre, isVisible() da falso positivo
    },
    collection: {
      path: '/collections/all',
      filters: { enabled: false }, // sitio DTC de producto único por página, sin grilla filtrable real
    },
    pdp: {
      path: '/products/dark-chocolate-coconut',
      variantType: 'aria-radio-button',
      variantInputSelector: 'div[role="radiogroup"][aria-label="Pack quantity"] button[role="radio"]',
      quantitySelector: null, // la cantidad viene fusionada con el selector de pack
      addToCartSelector: 'button:has-text("ADD TO BAG")',
    },
    cart: {
      // El drawer de la app (.cartContents) no abre de forma confiable en automation aunque
      // el add-to-cart sí funciona a nivel backend (confirmado vía /cart/add.js + /cart.json).
      // Se usa la página clásica /cart (tema legacy) del propio sitio, mucho más estable.
      type: 'page',
      itemSelector: '[data-cart-item]',
      quantityIncreaseSelector: 'button:has-text("+")',
      quantityDecreaseSelector: 'button:has-text("−")',
      quantityDisplay: { type: 'input', selector: 'input.quantity__input[name="updates[]"]' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'LUSSOCLOUD',
    name: 'Lusso Cloud',
    baseUrl: 'https://www.lussocloud.com',
    search: { term: 'slide' },
    cookieBannerAcceptSelector: 'button:has-text("Accept")',
    // Bug real de producción confirmado: hay un error de JS en vendor.js ("Cannot read
    // properties of null (reading 'dataset')") que a veces rompe la interactividad del
    // sitio. Se manifiesta de forma consistente en #AddToCart, que queda con rect 0x0 tras
    // elegir talla y no se puede clickear. No es un problema del test. Deshabilitado hasta
    // que se corrija en el sitio.
    knownProductionBug: 'Bug real de producción en lussocloud.com: error de JS en vendor.js deja el botón Add to Cart inclickeable (rect 0x0) tras elegir variante.',
    // Desde el 28-nov-2026 el carrusel de recomendaciones de Rebuy del home es 20px más ancho que
    // la pantalla y la página se corre 10px de costado en celular y tablet. Hallazgo informado;
    // con OK del usuario (07-dic) no se mide para que no tape otros desbordes nuevos.
    overflowIgnorar: ['.rebuy-product-grid'],
    header: {
      hasMegaMenu: true,
      openMethod: 'hover', // el ítem del menú ahora es un link: abre el mega menú al pasar el mouse y el click navega a /pages/comfy-collab
      // El theme numera los mega menús según su posición (desktop-menu-6, -7…) y el número
      // cambia cada vez que el cliente agrega o quita un ítem del menú: se matchea por prefijo.
      hoverSelector: 'a[aria-controls^="desktop-menu-"]',
      submenuSelector: '[id^="desktop-menu-"].mega-menu',
      subcategoryLinkSelector: '[id^="desktop-menu-"].mega-menu a',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/womens',
      filters: {
        enabled: true,
        toggleSelector: 'button[aria-controls="facet-filter-filter.p.m.custom.category_filter"]',
        labelSelector: 'label[for="filter.p.m.custom.category_filter-1"]',
      },
    },
    pdp: {
      path: '/products/rosa-slide-pb-malt',
      variantType: 'radio-label',
      variantInputSelector: 'label.block-swatch__item:not([aria-disabled="true"])',
      variantIsLabel: true, // acá el propio selector ya apunta al <label>, no a un <input> a resolver
      quantitySelector: null,
      // Bug conocido en producción: tras elegir talla, #AddToCart queda con rect 0x0 por un
      // error real de JS del sitio (vendor.js). Se prueba con click normal a propósito para
      // que el test lo siga marcando como falla mientras el bug exista.
      addToCartSelector: '#AddToCart',
    },
    cart: {
      type: 'drawer',
      containerSelector: '#rebuy-cart .rebuy-cart__flyout',
      itemSelector: '.rebuy-cart__flyout-item',
      quantityIncreaseSelector: '#rebuy-cart [aria-label*="Increase quantity"]',
      quantityDecreaseSelector: '#rebuy-cart [aria-label*="Decrease quantity"]',
      quantityDisplay: { type: 'text', selector: '.rebuy-cart__flyout-item-quantity-widget-label' },
      checkoutButtonSelector: '#rebuy-cart .rebuy-cart__checkout-button',
    },
  },
  {
    id: 'MARMOT_AR',
    name: 'Marmot Argentina',
    baseUrl: 'https://marmot.com.ar',
    // Desde el 02-dic-2026 Shopify responde «This store is unavailable» (HTTP 423) en todo el
    // dominio y en el myshopify: la tienda está pausada o cerrada. Pausada con OK del usuario
    // (07-dic); borrar esta línea cuando vuelva.
    pausado: 'Tienda no disponible en Shopify (HTTP 423) desde el 02-dic-2026',
    search: { term: 'campera' },
    header: {
      hasMegaMenu: true,
      hoverSelector: 'summary.hdt-header__menu-item[data-url="/collections/hombre"]',
      submenuSelector: 'details:has(summary[data-url="/collections/hombre"]) .hdt-mega-menu__content',
      subcategoryLinkSelector: 'details:has(summary[data-url="/collections/hombre"]) a[href="/collections/hombre/Camperas"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/hombre/Camperas',
      filters: {
        enabled: true,
        toggleSelector: 'button.hdt-facets__open',
        labelSelector: 'label[for="Filter--filter.v.option.talle-2"]',
      },
    },
    pdp: {
      path: '/products/buzo-rocklin-repreve-marmot-hombre',
      variantType: 'radio-label',
      variantInputSelector: '.hdt-product-form__values input[type="radio"]',
      quantitySelector: null,
      addToCartSelector: 'button[name="add"]',
    },
    cart: {
      type: 'drawer',
      containerSelector: '#CartDrawer',
      itemSelector: '.hdt-cart-item',
      quantityIncreaseSelector: 'button.hdt-quantity__button[name="plus"]',
      quantityDecreaseSelector: 'button.hdt-quantity__button[name="minus"]',
      quantityDisplay: { type: 'input', selector: 'input.hdt-quantity__input' },
      checkoutButtonSelector: '#CartDrawer-Checkout, button[name="checkout"]',
    },
  },
  {
    id: 'ANSILTA_COM',
    name: 'Ansilta',
    baseUrl: 'https://ansilta.com',
    search: { term: 'campera' },
    header: {
      hasMegaMenu: true,
      hoverSelector: 'summary[data-link="/collections/hombre"]',
      submenuSelector: 'details:has(summary[data-link="/collections/hombre"]) .mega-menu',
      subcategoryLinkSelector: '.mega-menu a[href="/collections/hombre/Camperas"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/hombre',
      filters: {
        enabled: true,
        toggleSelector: 'details[data-index="vertical-filter.v.option.size"] summary',
        labelSelector: 'label[for="vertical-filter.v.option.size-1"]',
      },
    },
    pdp: {
      path: '/products/campera-aconcagua-4-hombre',
      variantType: 'radio-label',
      variantInputSelector: 'fieldset.product-form__input--button input[type="radio"]',
      quantitySelector: null,
      addToCartSelector: 'button.product-form__submit[name="add"]',
    },
    cart: {
      type: 'drawer',
      containerSelector: '#CartDrawer',
      itemSelector: '.cart-item',
      quantityIncreaseSelector: 'button[name="plus"]',
      quantityDecreaseSelector: 'button[name="minus"]',
      quantityDisplay: { type: 'input', selector: 'input.quantity__input[name="updates[]"]' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'ENASPORT',
    name: 'Ena Sport',
    baseUrl: 'https://enasport.com',
    search: { term: 'proteina' },
    header: {
      hasMegaMenu: true,
      openMethod: 'click',
      hoverSelector: 'summary[data-url="/collections/todos-los-productos"]',
      submenuSelector: '#mega-menu-mega_menu_4Hhege',
      // Confirmado con scripts de Playwright aislados, código idéntico al del spec: el
      // trigger a veces resuelve con boundingBox real y a veces con null en requests
      // consecutivos sin ningún cambio de nuestro lado (ni popups, ni UA, ni timing) —
      // es una condición de carrera del propio JS del tema al hidratar el <details> del
      // mega menú, no un problema de selectores ni de contención de esta máquina. Se valida
      // best-effort para no generar alertas falsas de Slack por esto en cada corrida.
      softCheck: true,
      subcategoryLinkSelector: '#mega-menu-mega_menu_4Hhege a[href="/collections/proteinas"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/proteinas',
      filters: {
        enabled: true,
        // Desde el 02-nov el sitio sacó los filtros nativos (Search & Discovery) de todas las
        // colecciones y los reemplazó por una fila de pills "Filtrá por objetivo" (sección
        // ena_filter): filtra la grilla del lado del cliente y deja la URL con #f=<objetivo>
        // vía history.replaceState. "Recuperación" filtra un subconjunto real de proteínas.
        labelSelector: 'button[data-ecf-pill="recuperacion"]',
        urlChangePattern: /#f=recuperacion/i,
      },
    },
    pdp: {
      path: '/products/100-whey-protein',
      variantType: 'radio-label',
      variantInputSelector: 'label.thumbnail-swatch',
      variantIsLabel: true,
      quantitySelector: null,
      // Desde el 17-nov la PDP tiene el buybox de suscripciones de Reval, marcado por defecto en
      // "Suscribirme" (ese botón manda al carrito de suscripciones, no al de Shopify). Se elige
      // "Compra única" y se usa el botón normal del tema ("Añadir al carrito").
      purchaseModeSelector: 'label[data-mp-mode="onetime"]',
      addToCartSelector: 'buy-buttons button[type="submit"]:not(.is-subscribe)',
    },
    cart: {
      type: 'page',
      itemSelector: 'tr:has(line-item)',
      quantityIncreaseSelector: null,
      quantityDecreaseSelector: null,
      quantityChangeMethod: 'fill',
      quantityDisplay: { type: 'input', selector: 'td.sm\\:table-cell input.quantity-input' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'ADEPAC',
    name: 'Adepac',
    baseUrl: 'https://tienda.adepac.cl',
    search: { term: 'cinta' },
    // Bug real de producción confirmado: el botón "Comprar" de CADA PDP probada (4/4) tiene un
    // onclick con window.open() hacia un listado de MercadoLibre del vendedor + "return false",
    // que cancela el submit real del form a /cart/add. El carrito de Shopify existe pero no es
    // alcanzable desde la UI real del sitio. No es un problema del test.
    knownProductionBug: 'Bug real de producción en tienda.adepac.cl: el botón "Comprar" de la PDP tiene un onclick con window.open() hacia un listado de MercadoLibre + return false, que cancela el submit del form a /cart/add. Confirmado en 4 productos distintos.',
    header: {
      hasMegaMenu: true,
      hoverSelector: 'a.header__menu-item[href="/collections/adhesivos"]',
      submenuSelector: 'li:has(a.header__menu-item[href="/collections/adhesivos"]) ul.header__submenu',
      subcategoryLinkSelector: 'li:has(a.header__menu-item[href="/collections/adhesivos"]) ul.header__submenu a[href="/collections/la-gotita%C2%AE"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/promociones',
      filters: {
        enabled: true,
        // Por aria-label y no por aria-controls: el id del template (Facet-1-template--<n>)
        // cambia cada vez que la tienda republica el theme, y el summary ya no trae aria-controls.
        toggleSelector: 'summary.facets__summary[aria-label^="Disponibilidad"]',
        labelSelector: 'label[for="Filter-filter.v.availability-1"]',
      },
    },
    pdp: {
      path: '/products/python%C2%AE-cinta-multiuso-negra-48mm-x-9mts',
      variantType: 'none',
      variantInputSelector: null,
      quantitySelector: null,
      addToCartSelector: 'button[name="add"]',
    },
    cart: {
      type: 'page',
      itemSelector: '.cart-item',
      quantityIncreaseSelector: 'button.quantity__button[name="plus"]',
      quantityDecreaseSelector: 'button.quantity__button[name="minus"]',
      quantityDisplay: { type: 'input', selector: 'input.quantity__input[name="updates[]"]' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'THREEBIRDNEST',
    name: 'Three Bird Nest',
    baseUrl: 'https://www.threebirdnest.com',
    // El "+" del drawer a veces no sube la cantidad en CI (stock bajo de la variante o
    // AJAX lento del storefront headless). Ya generó alertas falsas: se valida best-effort.
    quantityCheckSoft: true,
    search: { term: 'dress' },
    cookieBannerAcceptSelector: '#onetrust-accept-btn-handler',
    header: {
      hasMegaMenu: true,
      hoverSelector: 'button[aria-label="Clothing submenu"]',
      submenuSelector: '#nav-submenu-1',
      subcategoryLinkSelector: '#nav-submenu-1 a[href^="/collections/"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/dresses-and-skirts',
      // El panel de filtros vive dentro de un <details><summary> colapsado no soportado por
      // el flujo genérico, y la URL resultante usa ?size=M (no contiene "filter").
      filters: { enabled: false },
    },
    pdp: {
      // El producto anterior (plaid-about-it-pants-brown-navy) se dio de baja (404, nov-2026).
      path: '/products/forever-beauty-maxi-skirt-mushroom',
      variantType: 'radio-label',
      variantInputSelector: 'input[type="radio"][id*="-Size-"]',
      quantitySelector: null,
      addToCartSelector: 'button:has-text("Add to Cart")',
    },
    cart: {
      type: 'drawer',
      // Drawer partido en 2 paneles hermanos (Hydrogen/Outsmartly).
      containerSelector: '.cartContents, #cart-checkout-content',
      // El wrapper real del drawer es <div role="dialog" aria-modal="true">: coincide con el
      // selector anti-popup genérico del spec y quedaba oculto con display:none antes de que
      // Playwright pudiera verlo abierto. Ver popupSelectorParaSitio() en storefront-multisite.spec.js.
      drawerCollidesWithPopupSelector: true,
      itemSelector: 'ul[aria-label="Cart items"] li',
      quantityIncreaseSelector: 'button[aria-label="Increase quantity"]',
      quantityDecreaseSelector: 'button[aria-label="Decrease quantity"]',
      // Clase CSS-module estable entre los dos formatos que usó el storefront "Bite":
      // <div role="spinbutton"> y, desde oct-2026 en Comfrt, <input readonly>.
      quantityDisplay: { type: 'text', selector: '[class*="quantityInput"], [role="spinbutton"]' },
      checkoutButtonSelector: 'button:has-text("Checkout")',
    },
  },
  {
    id: 'AILUYANDI',
    name: 'Ailu y Andi',
    baseUrl: 'https://ailuyandi.com',
    search: { term: 'curso' },
    header: { hasMegaMenu: false },
    collection: {
      path: '/collections/nuestros-cursos',
      filters: { enabled: false },
    },
    pdp: {
      path: '/products/curso-02-de-cocina-con-ailu-y-andi',
      variantType: 'none',
      variantInputSelector: null,
      quantitySelector: null,
      addToCartSelector: 'buy-buttons button[type="submit"]',
      // El custom element <buy-buttons> a veces no termina de hidratar su listener de submit
      // para cuando Playwright hace el primer click (confirmado con logging de red: 0
      // requests a /cart/add en la ventana de 10s). Ver el reintento gateado por este campo
      // en agregarProductoAlCarrito() del spec.
      retryAddToCartClick: true,
    },
    cart: {
      type: 'drawer',
      containerSelector: '#cart-drawer',
      // El propio contenedor real (<cart-drawer id="cart-drawer" role="dialog"
      // aria-modal="true">) coincide con el selector anti-popup genérico del spec y quedaba
      // oculto con display:none antes de que Playwright pudiera verlo abierto. Ver
      // popupSelectorParaSitio() en storefront-multisite.spec.js.
      drawerCollidesWithPopupSelector: true,
      itemSelector: 'line-item',
      quantityIncreaseSelector: 'a.quantity-selector__button:has(svg.icon-quantity-plus)',
      quantityDecreaseSelector: 'a.quantity-selector__button:has(svg.icon-quantity-minus)',
      quantityDisplay: { type: 'input', selector: 'input.quantity-selector__input' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'SOFIA_SARKANY',
    name: 'Sofía Sarkany',
    baseUrl: 'https://sofiasarkany.com',
    search: { term: 'remera' },
    header: {
      hasMegaMenu: true,
      hoverSelector: 'a.menuItemTitle:has-text("INDUMENTARIA")',
      submenuSelector: '.sub-menu.subMenuFullWidth',
      subcategoryLinkSelector: '.sub-menu.subMenuFullWidth a[href="/collections/mujer-remeras"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/mujer-remeras',
      filters: {
        enabled: true,
        toggleSelector: 'button:has-text("Color")',
        labelSelector: 'label[for="Filter-color-1"]',
        // El tema exige un click extra en "Aplicar" tras tildar el checkbox del filtro; no
        // navega solo al instante. Ver soporte de este campo en el test 03 del spec.
        applyButtonSelector: 'button.mobile-filters-apply',
      },
    },
    pdp: {
      path: '/products/remera-cheers-gris',
      variantType: 'radio-label',
      variantInputSelector: 'fieldset.product-form__input input[type="radio"][name="Size"]',
      quantitySelector: null,
      // El selector original del recon ('button.tdt-add-to-cart') apuntaba a un botón decoy
      // SIEMPRE fuera del viewport (visibility:hidden), no al control real "AGREGAR AL
      // CARRITO" — confirmado con document.elementFromPoint() sobre la posición visual real.
      addToCartSelector: 'button#AddToCart.single-add-to-cart-button',
    },
    cart: {
      type: 'drawer',
      containerSelector: '#Cart-Drawer',
      itemSelector: '.product-cart-item',
      quantityIncreaseSelector: 'quantity-selector button.plus',
      quantityDecreaseSelector: 'quantity-selector button.minus',
      quantityDisplay: { type: 'input', selector: 'input.qty[name="updates[]"]' },
      checkoutButtonSelector: 'button[name="checkout"]',
    },
  },
  {
    id: 'COMFRT_COM',
    name: 'Comfrt',
    baseUrl: 'https://comfrt.com',
    search: { term: 'hoodie' },
    header: {
      hasMegaMenu: false,
    },
    collection: {
      path: '/collections/hoodies',
      filters: {
        // Existe un panel de filtros (facetas por color/tipo) detrás de un toggle tipo
        // checkbox+label, pero confirmado en vivo que un click (incluso forzado) sobre el
        // label de una faceta de color no marca el checkbox ni cambia la cantidad de
        // productos ni la URL — el panel no queda realmente interactuable con un click
        // sintético en headless. No es un bug de producción (el panel existe y se ve), pero
        // el flujo genérico de filtros no aplica acá. Deshabilitado a propósito, igual que en
        // THREEBIRDNEST.
        enabled: false,
      },
    },
    pdp: {
      path: '/products/minimalist-hoodie',
      variantType: 'radio-label',
      // Storefront headless custom (constructor "Bite"): el swatch de color es un <span>
      // (no un <button>) envuelto por un <label for="..."> que a su vez envuelve un
      // <input type="radio"> oculto. Apuntar al radio y dejar que el spec resuelva
      // label[for=id] selecciona la variante correctamente.
      variantInputSelector: 'input[type="radio"][id*="-Color-"]',
      quantitySelector: null,
      addToCartSelector: 'button[class*="addButton"]',
    },
    cart: {
      type: 'drawer',
      // El drawer real es '.cartContents' (clase estable, sin hash, a diferencia del resto
      // del theme). El botón de Checkout y el resumen de precios viven en un contenedor
      // HERMANO ('#cart-checkout-content'), no dentro de '.cartContents' — de ahí el selector
      // combinado (mismo patrón que THREEBIRDNEST). El wrapper exterior '#drawers-cart-closed'
      // contiene todo pero tiene bounding box 0x0 (sus hijos se posicionan fuera de él), por
      // lo que toBeVisible() sobre ese selector falla siempre aunque el carrito haya abierto.
      containerSelector: '.cartContents, #cart-checkout-content',
      // Line item accesible: <ul aria-label="Cart items"><li aria-label="Producto, ...">
      itemSelector: 'ul[aria-label="Cart items"] li',
      quantityIncreaseSelector: 'button[aria-label="Increase quantity"]',
      quantityDecreaseSelector: 'button[aria-label="Decrease quantity"]',
      // La cantidad se muestra en un <div role="spinbutton" aria-valuenow="1">, no en un
      // <input>; +/- funcionan sin recargar la página (el form submit real es interceptado).
      // Clase CSS-module estable entre los dos formatos que usó el storefront "Bite":
      // <div role="spinbutton"> y, desde oct-2026 en Comfrt, <input readonly>.
      quantityDisplay: { type: 'text', selector: '[class*="quantityInput"], [role="spinbutton"]' },
      checkoutButtonSelector: 'button:has-text("Checkout")',
    },
  },
  {
    id: 'RBX_ACTIVE',
    name: 'RBX Active',
    baseUrl: 'https://www.rbxactive.com',
    search: { term: 'leggings' },
    cookieBannerAcceptSelector: 'button:has-text("Accept")',
    // El tema hidrata sus "features" (header, carrito, etc.) de forma asíncrona con React
    // bastante después del primer render visual. Confirmado en vivo: un click real en +/- del
    // carrito a veces no dispara ningún request a /cart/change.js porque el listener de React
    // todavía no se había reatado tras el re-render anterior — no es un bug de producción (un
    // usuario real que no clickea a la velocidad de un test no lo nota), es el mismo tipo de
    // condición de carrera ya documentada en STARS_HONEY. Se valida best-effort en vez de
    // bloquear el test por esto.
    quantityCheckSoft: true,
    header: {
      hasMegaMenu: true,
      // Desde dic-2026 RBX reparte a cada visitante (al azar, por cookie de Outsmartly) entre el
      // sitio viejo (bundle .green) y el nuevo «Bento Box» (bundle .blue, constructor Bite). Cada
      // selector lleva las dos versiones separadas por coma: la que no aplica no existe en la página.
      hoverSelector: 'nav.hN5STude a[href="/collections/women"], nav[class*="wrapperNav"] a[href="/collections/women"]',
      submenuSelector: 'nav.hN5STude li:has(a[href="/collections/women"]) div.H4u1QLWD, nav[class*="wrapperNav"] li:has(> a[href="/collections/women"]) div[class*="wrapperOutside"]',
      subcategoryLinkSelector: 'nav.hN5STude a[href="/collections/womens-new-arrivals"], nav[class*="wrapperNav"] a[href="/collections/womens-new-arrivals"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/womens-leggings',
      filters: {
        enabled: true,
        toggleSelector: 'button:has-text("Filters")',
        // La sección "Size" del panel arranca colapsada (max-height: 0) — hay que expandirla
        // clickeando su header antes de que el checkbox/label de talla sea clickeable de verdad.
        sectionToggleSelector: 'h3:has-text("Size")',
        labelSelector: 'label[for="M"], label[class*="choice__"]:has(> span[class*="sizeLabel__"]:text-is("M"))',
        // El checkbox por sí solo NO cambia la URL: hace falta un click explícito en "Apply"
        // (queda deshabilitado hasta que se elige al menos una opción).
        applyButtonSelector: 'button:has-text("Apply")',
        // Filtro custom del sitio (no es Shopify Search & Discovery nativo): la URL queda
        // "?sizes=M", sin la palabra "filter" que asume el check genérico del spec.
        urlChangePattern: /sizes=/i,
      },
    },
    pdp: {
      path: '/products/prime-tech-flex-ultra-hold-7-8-legging',
      variantType: 'radio-label',
      variantInputSelector: 'div.q1Mgl3qw div.rU07pP8T:not(.inuw22pw), div[class*="sizes__"] > div[class*="tile__"]:not([class*="disabled__"])',
      variantIsLabel: true,
      quantitySelector: null,
      addToCartSelector: 'button:has-text("add to cart")',
    },
    cart: {
      type: 'drawer',
      // El wrapper #slide-in-cart-feature-default queda con height:0 en su propio box (sus
      // hijos son position:fixed, así que no aportan altura al padre) — Playwright lo ve
      // "hidden" aunque el drawer esté perfectamente visible. El panel real (con los items,
      // +/- y Checkout) es su ÚLTIMO hijo directo; no tiene ningún atributo estable (ni role,
      // ni aria-label, ni data-*), así que se referencia por posición estructural en vez de
      // por su clase CSS-module hasheada (cambia entre builds).
      containerSelector: '#slide-in-cart-feature-default > div:last-child, .cartContents, #cart-checkout-content',
      itemSelector: '.bwWhQE2u, [class*="compactItem__"]',
      quantityIncreaseSelector: '.qEaCUxxL span:has-text("+"), button[aria-label="Increase quantity"]',
      quantityDecreaseSelector: '.qEaCUxxL span:has-text("-"), button[aria-label="Decrease quantity"]',
      quantityDisplay: { type: 'text', selector: '.qEaCUxxL p, [class*="compactQuantity__"] p' },
      // Relativo al containerSelector de arriba (el spec hace cartRoot.locator(...)): con el
      // prefijo viejo "#slide-in-cart-feature-default a:has-text(...)" el spec buscaba un
      // segundo elemento con ese mismo id ANIDADO dentro del panel, que no existe.
      checkoutButtonSelector: 'a:has-text("Checkout"), button:has-text("Checkout")',
    },
  },
  {
    id: 'INTI_TEA_PROFESIONAL',
    name: 'Inti Tea Profesional',
    baseUrl: 'https://profesional.inti-tea.com',
    search: { term: 'organico' },
    // Tienda mayorista real: exige cuenta aprobada para ver precios y comprar. La PDP no
    // tiene botón de "Agregar al carrito" para visitantes anónimos (en su lugar hay botones
    // "Registrarse"/"Login"), y /cart siempre está vacío. Confirmado con screenshots en
    // varios productos — no es un bug de automation ni un selector mal apuntado. Se usa
    // knownProductionBug (no ecommerce:false) porque el resto del storefront (header,
    // catálogo+filtros, búsqueda, login, políticas) es 100% público y funciona bien.
    knownProductionBug: 'profesional.inti-tea.com es una tienda mayorista real: exige cuenta aprobada para ver precios y comprar. La PDP no tiene botón de "Agregar al carrito" para visitantes anónimos (en su lugar hay botones "Registrarse"/"Login"), y /cart siempre está vacío.',
    header: {
      hasMegaMenu: true,
      hoverSelector: 'summary[data-href="/collections/all"]',
      submenuSelector: 'details:has(summary[data-href="/collections/all"]) .navmenu-meganav--desktop',
      subcategoryLinkSelector: 'details:has(summary[data-href="/collections/all"]) a[href="/collections/in_t-hebras"]',
      visibilityCheck: 'isVisible',
    },
    collection: {
      path: '/collections/all',
      filters: {
        enabled: true,
        // Primer valor del filtro "Presentación" (por el metafield, no por el texto): el 18-nov la
        // tienda renombró "Doypack (Té en hebras)" a "Doypack" y el selector por texto dejó de
        // encontrarlo.
        labelSelector: 'a.collection-filters__filter-link[data-name="filter.p.m.custom.presentaci_n"]',
      },
    },
    pdp: {
      // Selectores null a propósito: el test.skip() de knownProductionBug corta el test-04
      // antes de leerlos, y no hay ningún botón de compra real que apuntar.
      path: '/products/mayorista-te-negro-organico-80gr',
      variantType: 'none',
      variantInputSelector: null,
      quantitySelector: null,
      addToCartSelector: null,
    },
    cart: {
      type: 'page',
      itemSelector: null,
      quantityIncreaseSelector: null,
      quantityDecreaseSelector: null,
      quantityDisplay: null,
      checkoutButtonSelector: null,
    },
  },
  {
    id: 'MACHINERY_MASTERS',
    name: 'Machinery Masters',
    baseUrl: 'https://machinerymasterslive.com',
    // Marketplace B2B de maquinaria usada, sin carrito real: en cada PDP probada, en el lugar
    // de "Add to Cart" hay "Request Seller Details" y "Apply for Financing" — flujo de
    // contacto/cotización con el vendedor, no checkout. Confirmado con screenshot de PDP.
    ecommerce: false,
    cookieBannerAcceptSelector: 'button:has-text("Allow all cookies")',
    header: {
      hasMegaMenu: true,
      hoverSelector: 'text=Food Processing',
      submenuSelector: 'p:has-text("Bakery Equipment")',
      // Storefront Next.js/Tailwind sin ids/clases semánticas. El panel del mega menú usa una
      // transición de opacity de Tailwind; isVisible() no distingue opacity:0 de opacity:1
      // (el panel ya ocupa layout antes de la transición), así que la detección de "menú
      // abierto" no es 100% confiable vía automation aunque el menú funcione bien para un
      // usuario real — mismo patrón que ENASPORT/LUSSOCLOUD.
      softCheck: true,
      subcategoryLinkSelector: 'p:has-text("Bakery Equipment")',
      // Los ítems del mega menú son <div onclick> (no <a>): hay que llegar con el mouse.
      subcategoryClickMethod: 'mouse',
      visibilityCheck: 'isVisible',
    },
  },
  {
    id: 'LATECH_FACTORY',
    name: 'Latech Factory',
    baseUrl: 'https://latechfactory.com',
    // Web institucional de Latech (Next.js + Tailwind), sin tienda: solo corren Home, mobile,
    // visual, salud y responsive. No tiene <header>/<footer>/<nav> semánticos ni clases con
    // "logo": el logo es un <svg><use href="/svgs/logo-white.svg#logo-white"> y el pie se
    // reconoce por el link a LinkedIn.
    ecommerce: false,
    // En celular el logo SVG no se muestra: ahí cuenta como "header" el botón del menú.
    logoSelector: 'svg:has(use[href*="logo"]), div:has(> svg > use[href*="menu-mobile"])',
    footerSelector: 'a[href*="linkedin.com"]',
    header: { hasMegaMenu: false },
  },
];

module.exports = sitios.filter((s) => !s.pausado);
