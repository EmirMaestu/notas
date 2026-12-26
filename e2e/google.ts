import type { Page } from '@playwright/test';

/** Desde /login, entra con el Google de mentira (e2e/fake-google.mjs). La primera vez crea la cuenta. */
export async function signInWithGoogle(page: Page, email: string): Promise<void> {
  await page.getByRole('link', { name: 'Continuar con Google' }).click();
  await page.getByLabel('Email de Google').fill(email);
  await page.getByRole('button', { name: 'Elegir cuenta' }).click();
  // La vuelta es una carga completa: hasta que React hidrata, un Enter en un campo se pierde.
  await page.waitForFunction(() => {
    const control = document.querySelector('main input:not([type=hidden]), main button');
    return control !== null && Object.keys(control).some((key) => key.startsWith('__reactProps'));
  });
}
