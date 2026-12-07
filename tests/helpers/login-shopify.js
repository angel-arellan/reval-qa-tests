// Verifica que /account/login lleve a un login usable.
//
// Desde nov/dic-2026 casi todas las tiendas usan las cuentas nuevas de Shopify: /account/login
// redirige al login que aloja Shopify (login.<dominio>, account.<dominio>, myaccount.<dominio> o
// shopify.com/authentication/<id>/…). Ahí el email es un input type="text" con
// autocomplete="email" y el form no tiene action, así que el selector viejo
// (form[action*="/account"], input[type="email"]) no encuentra nada.
//
// A los servidores de GitHub ese login a veces les muestra una verificación de Shopify
// ("Your connection needs to be verified before you can proceed") que un comprador no ve. Se
// espera a que se resuelva sola; si sigue, alcanza con haber llegado al login de Shopify (la
// tienda redirige bien) y se deja anotado. Fuera del login de Shopify la verificación falla
// como «Bloqueo en Login», que el informe semanal no cuenta como falla de la tienda.
const { expect } = require('@playwright/test');

const CAMPO_LOGIN = [
  'input[type="email"]:visible',
  'input[autocomplete="email"]:visible',
  'form[action*="/account"]:visible',
].join(', ');

const LOGIN_SHOPIFY = /shopify\.com\/|\/authentication\/|\/\/(login|account|myaccount)\./i;

async function verificarAccesoLogin(page, testInfo, nombre) {
  const campo = page.locator(CAMPO_LOGIN).first();
  const verificacion = page.getByText(/connection needs to be verified/i).first();

  await Promise.race([
    campo.waitFor({ state: 'visible', timeout: 15000 }),
    verificacion.waitFor({ state: 'visible', timeout: 15000 }),
  ]).catch(() => {});

  if (await verificacion.isVisible().catch(() => false)) {
    await verificacion.waitFor({ state: 'hidden', timeout: 20000 }).catch(() => {});
    if (await verificacion.isVisible().catch(() => false)) {
      const url = page.url();
      expect(LOGIN_SHOPIFY.test(url), `Bloqueo en Login: verificación anti-robots fuera del login de Shopify (${url})`).toBe(true);
      testInfo.annotations.push({
        type: 'info',
        description: `Login de ${nombre}: la tienda redirige bien al login de Shopify; Shopify pidió verificación a los servidores de prueba, así que no se vio el formulario.`,
      });
      return;
    }
  }

  await expect(campo, `No se encontró el formulario de login en ${nombre}`).toBeVisible();
}

module.exports = { verificarAccesoLogin };
