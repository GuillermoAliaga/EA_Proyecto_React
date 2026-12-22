import { expect, test } from '@playwright/test';

test.describe('E2E — React Web App (Auth & Navigation)', () => {
  test('redirige a /login al intentar abrir una ruta protegida sin sesión', async ({ page }) => {
    await page.goto('/activities');

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  });

  test('muestra error al iniciar sesión con credenciales incorrectas', async ({ page }) => {
    await page.goto('/login');

    await page.getByLabel('Email').fill('no-existe-e2e@example.com');
    await page.getByLabel('Contraseña').fill('PasswordIncorrecta123');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('flujo completo: registro -> login -> navegar -> recargar (persistencia) -> logout', async ({ page }) => {
    const uniqueId = Date.now();
    const userName = `E2E User ${uniqueId}`;
    const userEmail = `e2e.react.${uniqueId}@example.com`;
    const userPassword = 'Password123!';

    // 1. Registro de usuario nuevo
    await page.goto('/register');
    await page.locator('#name').fill(userName);
    await page.locator('#email').fill(userEmail);
    await page.locator('#password').fill(userPassword);
    await page.locator('#confirmPassword').fill(userPassword);
    await page.locator('#terms').check();
    await page.getByRole('button', { name: 'Registrarme' }).click();

    // Redirección al login con banner de confirmación
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('.kp-status-banner')).toContainText('Cuenta creada');

    // 2. Login con la cuenta recién creada
    await page.locator('#email').fill(userEmail);
    await page.locator('#password').fill(userPassword);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.nav-user')).toHaveText(userName);

    // 3. Navegar a Actividades
    await page.getByRole('link', { name: 'Actividades', exact: true }).click();
    await expect(page).toHaveURL(/\/activities$/);

    // 4. Recargar la página y comprobar que la sesión persiste (refresh token cookie)
    await page.reload();
    await expect(page).toHaveURL(/\/activities$/);
    await expect(page.locator('.nav-user')).toHaveText(userName);

    // 5. Cerrar sesión
    await page.getByRole('button', { name: 'Salir' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 6. Volver a intentar entrar en /activities -> bloqueado
    await page.goto('/activities');
    await expect(page).toHaveURL(/\/login$/);
  });
});
