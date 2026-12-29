import { expect, test } from '@playwright/test';
import { signInWithGoogle } from './google';

test('iconos: el emoji de una lista se ve como icono, se elige otro, y el título de una tarea conserva el suyo', async ({ page }) => {
  await page.goto('/login');
  await signInWithGoogle(page, `e2e-iconos-${Date.now()}@example.com`);
  await expect(page).toHaveURL(/\/app\/today/);
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });

  await nav.getByRole('button', { name: 'Nueva lista' }).click();
  await page.getByLabel('Nombre de la lista').fill('🏡 Hogar');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hogar', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Hogar', exact: true }).locator('.lucide-house')).toBeVisible();

  await nav.getByRole('button', { name: 'Editar Hogar' }).click();
  await expect(page.getByLabel('Nombre de la lista')).toHaveValue('Hogar');
  await expect(page.getByRole('radio', { name: 'Casa' })).toBeChecked();
  await page.getByRole('radio', { name: 'Plantas' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(nav.getByRole('link', { name: 'Hogar', exact: true }).locator('.lucide-leaf')).toBeVisible();

  // El título guardado no cambia: se edita sin el emoji y se vuelve a guardar con él.
  await page.getByLabel('Nueva tarea').fill('📚 Leer');
  await page.getByLabel('Nueva tarea').press('Enter');
  const row = page.locator('[data-task-link]').first();
  await expect(row.locator('.lucide-book-open')).toBeVisible();
  await row.click();
  const title = page.getByLabel('Título');
  await expect(title).toHaveValue('Leer');
  await title.fill('Leer más');
  await title.blur();
  await expect(row).toContainText('Leer más');
  await page.reload();
  await expect(title).toHaveValue('Leer más');
  await expect(row.locator('.lucide-book-open')).toBeVisible();
});
