import { expect, test } from '@playwright/test';
import { signInWithGoogle } from './google';

test('alta con Google, tarea con agregado rápido, detalle, completar y papelera', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;

  await page.goto('/login');
  await signInWithGoogle(page, email);
  await expect(page).toHaveURL(/\/app\/today/);

  await page.getByLabel('Nueva tarea').fill('Comprar pan !alta #super');
  await page.getByLabel('Nueva tarea').press('Enter');
  await expect(page.getByRole('link', { name: /Comprar pan/ })).toBeVisible();
  // La etiqueta aparece en la fila (al pasar por encima) y en ⌘K.
  await expect(page.getByRole('link', { name: /Comprar pan.*#super/ })).toBeVisible();

  await page.getByRole('link', { name: /Comprar pan/ }).click();
  await page.getByLabel('Nueva subtarea').fill('Integral');
  await page.getByLabel('Nueva subtarea').press('Enter');
  await expect(page.getByLabel('Editar subtarea 1')).toHaveValue('Integral');

  // Sin confirmación: la fila sale y un toast ofrece «Deshacer».
  await page.getByRole('button', { name: 'Mandar a la papelera' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Tarea enviada a la papelera' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Comprar pan/ })).toHaveCount(0);

  // Papelera, Completadas y etiquetas se abren desde ⌘K (la barra lateral solo tiene las 4 vistas).
  await page.goto('/app/trash');
  await page.getByRole('link', { name: /Comprar pan/ }).click();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(page.getByRole('link', { name: /Comprar pan/ })).toHaveCount(0);

  await page.getByRole('link', { name: 'Hoy', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Completar "/ }).first().click();
  await expect(page.getByRole('checkbox', { name: /^Marcar ".*" como pendiente/ })).toBeVisible();
  // Pasado el margen de 600 ms para deshacer se guarda y la fila sale de Hoy: recién ahí se navega.
  await expect(page.getByRole('link', { name: /Comprar pan/ })).toHaveCount(0);
  await page.goto('/app/completed');
  await expect(page.getByRole('link', { name: /Comprar pan/ })).toBeVisible();

  await page.getByRole('link', { name: 'Configuración' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/app/today');
  await expect(page).toHaveURL(/\/login/);
});

test('la política de privacidad es pública y se llega desde el login', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Política de privacidad' }).click();
  await expect(page).toHaveURL(/\/privacidad$/);
  await expect(page.getByRole('heading', { name: 'Política de privacidad' })).toBeVisible();
});
