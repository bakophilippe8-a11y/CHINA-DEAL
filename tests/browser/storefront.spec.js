const { test, expect } = require('@playwright/test');
const pages = ['index', 'categories', 'categorie', 'offres', 'recherche', 'produit', 'panier',
  'compte', 'connexion', 'inscription', 'mot-de-passe-oublie', 'contact', 'faq', 'a-propos'];

test('all pages load without browser errors or missing assets', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== new URL(page.url()).origin && page.url() !== 'about:blank')
      errors.push('External request: ' + request.url());
  });
  page.on('response', (response) => { if (response.status() >= 400) errors.push(response.url()); });
  for (const name of pages) {
    await page.goto('/' + name + '.html');
    await expect(page.locator('main')).toBeVisible();
    if (!['connexion', 'inscription'].includes(name)) {
      await expect(page.locator('header')).toBeVisible();
    }
  }
  expect(errors).toEqual([]);
});
test('category navigation and unknown references', async ({ page }) => {
  await page.goto('/categories.html');
  await expect(page.locator('.cat-directory-card')).toHaveCount(5);
  await page.locator('.cat-directory-card').first().click();
  await expect(page.locator('#catTitle')).toContainText('Vêtements');
  await expect(page.locator('#catGrid')).toContainText('Aucune référence');
  await page.goto('/categorie.html?cat=missing');
  await expect(page.locator('#catTitle')).toHaveText('Catégorie introuvable');
  await page.goto('/produit.html?id=missing');
  await expect(page.locator('#productDetailRoot')).toContainText('indisponible');
  await expect(page.locator('#relatedGrid')).toBeHidden();
});
test('search treats URL input as text and finds categories', async ({ page }) => {
  await page.goto('/');
  await page.locator('#searchInput').fill('Téléphones');
  await page.locator('.search-btn').click();
  await expect(page.getByText('Catégories correspondantes')).toBeVisible();
  await page.goto('/recherche.html?q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E');
  await expect(page.locator('#searchTitle')).toContainText('<img');
  await expect(page.locator('#searchTitle img')).toHaveCount(0);
});
test('empty catalogue filters and unavailable services remain honest', async ({ page }) => {
  await page.goto('/offres.html');
  await page.getByRole('button', { name: 'Chaussures' }).click();
  await expect(page.getByRole('button', { name: 'Chaussures' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#offerSort').selectOption('desc');
  await expect(page.locator('#offersGrid')).toContainText('Aucune référence');
  await page.goto('/connexion.html');
  await expect(page.locator('.auth-form-side[data-view="login"] h1')).toHaveText('Connexion');
  await page.goto('/contact.html');
  await expect(page.locator('form textarea')).toHaveCount(0);
  await page.goto('/faq.html');
  await page.getByText('Quels moyens de paiement seront acceptés ?').click();
  await expect(page.getByText('Les moyens de paiement ne sont pas encore configurés.', { exact: false })).toBeVisible();
});
test('category menu opens, closes, reopens and navigates on desktop and mobile', async ({ page }) => {
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/');
    await expect(page.locator('.category-sidebar')).toHaveCount(0);
    const trigger = page.getByRole('button', { name: 'Toutes les catégories' });
    await trigger.click();
    await expect(page.locator('#categoryMenu')).toBeVisible();
    await trigger.click();
    await expect(page.locator('#categoryMenu')).toBeHidden();
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.locator('#categoryMenu').getByRole('link', { name: 'Chaussures' }).click();
    await expect(page.locator('#catTitle')).toHaveText('Chaussures');
    await page.getByRole('button', { name: 'Toutes les catégories' }).click();
    await expect(page.locator('#categoryMenu')).toBeVisible();
    await page.goBack();
    await expect(page.locator('#categoryMenu')).toBeHidden();
  }
});
test('navigation links and browser back work across pages', async ({ page }) => {
  await page.goto('/');
  for (const target of ['offres.html', 'a-propos.html', 'faq.html', 'contact.html']) {
    await page.locator('.nav-links a[href="' + target + '"]').click();
    await expect(page).toHaveURL(new RegExp(target.replace('.', '\\.') + '$'));
    await expect(page.locator('.nav-links a[href="' + target + '"]')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(page.locator('#heroSlider')).toBeVisible();
  }
});
test('shared navigation stays aligned between home and catalogue', async ({ page }) => {
  await page.goto('/');
  const home = await page.locator('.nav-links a[href="offres.html"]').boundingBox();
  await page.locator('.nav-links a[href="offres.html"]').click();
  const catalogue = await page.locator('.nav-links a[href="offres.html"]').boundingBox();
  expect(Math.abs(home.x - catalogue.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(home.width - catalogue.width)).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Toutes les catégories' }).click();
  await page.locator('#categoryMenu').getByRole('link', { name: 'Chaussures' }).click();
  await expect(page.locator('#catTitle')).toHaveText('Chaussures');
});
test('separate signup and login buttons in the header lead to dedicated pages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.auth-signup-link')).toHaveText('S’inscrire');
  await expect(page.locator('.auth-login-link')).toHaveText('Se connecter');
  await page.locator('.auth-login-link').click();
  await expect(page).toHaveURL(/\/connexion\.html/);
  await expect(page.locator('#authTrack')).toHaveAttribute('data-view', 'login');
  await expect(page.getByText('Pas encore de compte ?')).toBeVisible();
  await page.getByRole('link', { name: 'Créer un compte' }).click();
  await expect(page.locator('#authTrack')).toHaveAttribute('data-view', 'register');
  await expect(page.locator('.auth-form-side[data-view="register"] h1')).toHaveText('Créer un compte');
  await expect(page.getByRole('button', { name: /Acheteur/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Commerçant/ })).toBeVisible();
  await expect(page.locator('.auth-form-side[data-view="register"] .google-btn')).toContainText('Google');
  await expect(page.getByText('Déjà un compte ?')).toBeVisible();
  await page.getByRole('link', { name: 'Se connecter' }).last().click();
  await expect(page.locator('#authTrack')).toHaveAttribute('data-view', 'login');
});
test('email registration, automatic referral code, logout and email login', async ({ page }) => {
  const email = 'test.' + Date.now() + '@exemple.com';
  await page.goto('/inscription.html');
  const form = page.locator('#registerForm');
  await form.locator('[name=lastName]').fill('TEST_NOM');
  await form.locator('[name=firstName]').fill('TEST_PRENOM');
  await form.locator('[name=city]').fill('Kadi');
  await form.locator('[name=neighborhood]').fill('TEST_QUARTIER');
  await form.locator('[name=identifier]').fill(email);
  await form.locator('[name=password]').fill('test-password-123');
  await form.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page).toHaveURL(/\/index\.html/);
  await expect(page.locator('#authHeaderLabel')).toContainText('TEST_PRENOM');
  await expect(page.getByRole('status')).toContainText('Bienvenue');
  await page.goto('/compte.html');
  await expect(page.locator('#accountWelcome')).toContainText('TEST_PRENOM');
  await page.locator('#tabParrainage').click();
  const code = (await page.locator('.code-box strong').textContent()).trim();
  expect(code).toMatch(/^[A-Z2-9]{8}$/);
  await expect(page.locator('#referralRoot')).toContainText('Les 5 premiers parrains récompensés');
  await page.locator('#tabCommandes').click();
  await expect(page.locator('#ordersRoot')).toContainText('Aucune commande');
  await page.locator('#tabInfos').click();
  await expect(page.locator('#profileForm [name=city]')).toHaveValue('Kadi');
  await page.locator('#profileForm [name=city]').fill('Ouahigouya');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await expect(page.getByText('Profil enregistré.')).toBeVisible();
  await page.locator('#logoutBtn').click();
  await expect(page.getByText('Vous êtes déconnecté.')).toBeVisible();
  await expect(page.locator('.auth-signup-link')).toBeVisible();
  await page.goto('/connexion.html');
  await page.locator('#loginForm [name=identifier]').fill(email);
  await page.locator('#loginForm [name=password]').fill('test-password-123');
  await page.locator('#loginForm').getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(/\/index\.html/);
  await expect(page.locator('#authHeaderLabel')).toContainText('TEST_PRENOM');
  await page.goto('/compte.html');
  await expect(page.locator('#profileForm [name=city]')).toHaveValue('Ouahigouya');
});
test('registration accepts a sponsor code from the link', async ({ page }) => {
  await page.goto('/inscription.html?parrain=AB12CD34');
  await expect(page.locator('#registerForm [name=referralCode]')).toHaveValue('AB12CD34');
});
test('auth pages fit one screen without scrolling and animate between both sides', async ({ browser }) => {
  for (const width of [1440, 1280, 375]) {
    const page = await browser.newPage({ viewport: { width, height: 720 } });
    const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:4173';
    await page.goto(base + '/connexion.html');
    const scroll = await page.evaluate(() => ({
      vertical: document.documentElement.scrollHeight - innerHeight,
      bodyOverflow: getComputedStyle(document.body).overflow
    }));
    expect(scroll.vertical).toBeLessThanOrEqual(1);
    await expect(page.locator('#loginForm')).toBeVisible();
    await page.locator('[data-switch="register"]').first().click();
    await expect(page.locator('#authTrack')).toHaveAttribute('data-view', 'register');
    await expect(page.locator('#registerForm')).toBeVisible();
    const after = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    expect(after).toBeLessThanOrEqual(1);
    const transform = await page.locator('#authTrack').evaluate((n) => getComputedStyle(n).transform);
    expect(transform).not.toBe('none');
    await page.close();
  }
});
test('stale cart entries are preserved until explicitly removed', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('china_deal_cart_v1', JSON.stringify([{ id: 'TEST_OLD', qty: 2 }])));
  await page.goto('/panier.html');
  await expect(page.locator('#cartPageRoot')).toContainText('Référence indisponible');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('china_deal_cart_v1')).length)).toBe(1);
  await page.getByRole('button', { name: 'Retirer' }).click();
  await expect(page.locator('#cartPageRoot')).toContainText('Votre panier est vide');
});
test('mobile layout and manual carousel are keyboard accessible', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Bannière suivante' }).click();
  await expect(page.locator('.hero-slide.active')).toContainText('SÉLECTIONS');
  await expect(page.locator('.hero-slide').first()).toHaveAttribute('aria-hidden', 'true');
  await page.getByRole('button', { name: 'Bannière précédente' }).click();
  for (const name of pages) {
    await page.goto('/' + name + '.html');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});
test('published reference rendering and cart flow with isolated test records', async ({ page }) => {
  await page.route('**/data.js', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace('const CATALOG = [];',
      "const CATALOG = [{id:'TEST_A',name:'TEST_A',categorySlug:'chaussures',description:'TEST'}];");
    await route.fulfill({ response, body });
  });
  await page.goto('/produit.html?id=TEST_A');
  await expect(page.getByRole('heading', { name: 'TEST_A' })).toBeVisible();
  await page.getByRole('button', { name: 'Augmenter la quantité' }).click();
  await page.getByRole('button', { name: 'Ajouter au panier' }).click();
  await page.getByRole('link', { name: 'Voir le panier' }).click();
  await expect(page.locator('#cartPageRoot')).toContainText('TEST_A');
  await page.getByRole('button', { name: 'Diminuer la quantité' }).click();
  await expect(page.locator('.cart-qty strong')).toHaveText('1');
});
test('catalogue failure can be retried', async ({ page }) => {
  await page.route('**/script.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body + `
      { const list = window.ChinaDeal.catalog.list;
        let failed = false;
        window.ChinaDeal.catalog.list = async () => {
          if (!failed) { failed = true; throw Error('test failure'); }
          return list();
        };
      }` });
  });
  await page.goto('/categories.html');
  await expect(page.getByText('Chargement impossible')).toBeVisible();
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.locator('.cat-directory-card')).toHaveCount(5);
});
test('catalogue fields are rendered as text', async ({ page }) => {
  await page.route('**/data.js', async (route) => {
    const response = await route.fetch();
    const record = { id: 'TEST_X', name: '<img src=x onerror=alert(1)>', categorySlug: 'chaussures',
      description: '<script>alert(1)</script>' };
    const body = (await response.text()).replace('const CATALOG = [];', 'const CATALOG = ' + JSON.stringify([record]) + ';');
    await route.fulfill({ response, body });
  });
  await page.goto('/produit.html?id=TEST_X');
  await expect(page.locator('.detail-info h1')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.detail-info img, .detail-info script')).toHaveCount(0);
});
test('skip link, footer, contrast and carousel targets are accessible', async ({ page }) => {
  for (const name of pages) {
    await page.goto('/' + name + '.html');
    await expect(page.locator('.skip-link')).toHaveAttribute('href', '#contenu');
    await expect(page.locator('main#contenu')).toHaveCount(1);
    if (!['connexion', 'inscription'].includes(name)) {
      await expect(page.locator('footer')).toBeVisible();
    }
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
    if (await page.locator('.bf-flag').count()) {
      await expect(page.locator('.bf-flag')).toHaveAttribute('role', 'img');
    }
  }
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  const dot = await page.locator('.dot').first().boundingBox();
  expect(dot.width).toBeGreaterThanOrEqual(24);
  expect(dot.height).toBeGreaterThanOrEqual(24);
  const searchColor = await page.locator('.search-btn').evaluate((node) => getComputedStyle(node).color);
  expect(searchColor).toBe('rgb(14, 14, 14)');
});
