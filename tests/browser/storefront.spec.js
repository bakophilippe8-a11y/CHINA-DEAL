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
    if (['connexion', 'inscription'].includes(name)) {
      await expect(page.locator('.top-bar')).toBeVisible();
    } else {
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
  await expect(page.getByRole('heading', { name: 'Connexion', level: 1 })).toBeVisible();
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
test('client-only auth: header buttons and bottom links slide between login and signup', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.auth-signup-link')).toHaveText('S’inscrire');
  await expect(page.locator('.auth-login-link')).toHaveText('Se connecter');
  await page.locator('.auth-login-link').click();
  await expect(page).toHaveURL(/\/connexion\.html/);
  await expect(page.locator('#authStage')).toHaveAttribute('data-view', 'login');
  await expect(page.locator('#loginForm')).toBeVisible();
  await expect(page.getByText('Bon retour sur CHINA DEAL !')).toBeVisible();
  await expect(page.getByText('Pas encore de compte ?')).toBeVisible();
  await expect(page.locator('.auth-home-btn').first()).toBeVisible();
  await expect(page.getByText(/Commerçant|Acheteur/)).toHaveCount(0);
  const before = await page.locator('#authTrack').evaluate((n) => getComputedStyle(n).transform);
  await page.getByRole('link', { name: 'Créer un compte' }).click();
  await expect(page.locator('#authStage')).toHaveAttribute('data-view', 'register');
  await expect(page).toHaveURL(/\/inscription\.html/);
  await expect(page.locator('#registerForm')).toBeVisible();
  await expect(page.getByText('Rejoignez CHINA DEAL !')).toBeVisible();
  await expect(page.getByText('Déjà un compte ?')).toBeVisible();
  await expect(page.getByText(/Commerçant|Acheteur/)).toHaveCount(0);
  await expect.poll(() => page.locator('#authTrack').evaluate((n) => getComputedStyle(n).transform)).not.toBe(before);
  await page.getByRole('link', { name: 'Se connecter' }).last().click();
  await expect(page.locator('#authStage')).toHaveAttribute('data-view', 'login');
  await expect(page).toHaveURL(/\/connexion\.html/);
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
test('no manual referral code field; code assigned automatically and link sponsor applied', async ({ page }) => {
  const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:4173';
  const sponsorRes = await page.request.post(base + '/api/register', {
    headers: { Origin: base },
    data: { lastName: 'SPONSOR', firstName: 'SPONSOR', phone: String(Date.now()).slice(-8),
      city: 'Kadi', neighborhood: 'Centre', password: 'test-password-123' }
  });
  expect(sponsorRes.status()).toBe(201);
  const sponsorCode = (await sponsorRes.json()).profile.referralCode;
  await page.goto('/inscription.html?parrain=' + sponsorCode);
  await expect(page.locator('#registerForm [name=referralCode]')).toHaveCount(0);
  await expect(page.getByText('Votre code de parrainage est attribué automatiquement.')).toBeVisible();
  let sentReferral = null;
  await page.route('**/api/register', async (route) => {
    sentReferral = JSON.parse(route.request().postData() || '{}').referralCode || null;
    await route.continue();
  });
  const form = page.locator('#registerForm');
  await form.locator('[name=lastName]').fill('TEST_NOM');
  await form.locator('[name=firstName]').fill('TEST_PRENOM');
  await form.locator('[name=city]').fill('Kadi');
  await form.locator('[name=neighborhood]').fill('TEST_QUARTIER');
  await form.locator('[name=identifier]').fill('auto.' + Date.now() + '@exemple.com');
  await form.locator('[name=password]').fill('test-password-123');
  await form.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page).toHaveURL(/\/index\.html/);
  expect(sentReferral).toBe(sponsorCode);
  await page.goto('/compte.html');
  await page.locator('#tabParrainage').click();
  expect((await page.locator('.code-box strong').textContent()).trim()).toMatch(/^[A-Z2-9]{8}$/);
});
test('compact auth layout: home button top-left and no desktop scroll at 1366x768 / 1920x1080', async ({ browser }) => {
  const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:4173';
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(base + '/connexion.html');
    const info = await page.evaluate(() => {
      const panel = document.querySelector('.auth-slide .auth-white-panel');
      const home = panel.querySelector('.auth-home-btn');
      const p = panel.getBoundingClientRect();
      const b = home.getBoundingClientRect();
      const inner = panel.querySelector('.auth-white-inner');
      return {
        scroll: document.documentElement.scrollHeight - innerHeight,
        offsetLeft: Math.round(b.left - p.left),
        offsetTop: Math.round(b.top - p.top),
        position: getComputedStyle(home).position,
        insideFormBlock: inner.contains(home),
        formCentered: Math.abs((inner.getBoundingClientRect().left - p.left) -
          (p.right - inner.getBoundingClientRect().right)) <= 2,
        formTop: Math.round(document.querySelector('#loginForm').getBoundingClientRect().top - p.top)
      };
    });
    expect(info.scroll).toBeLessThanOrEqual(1);
    expect(info.position).toBe('static');
    expect(info.insideFormBlock).toBe(false);
    expect(info.formCentered).toBe(true);
    expect(info.offsetLeft).toBeLessThanOrEqual(32);
    expect(info.offsetTop).toBeLessThanOrEqual(28);
    expect(info.formTop).toBeLessThan(300);
    await expect(page.getByRole('link', { name: 'Mot de passe oublié ?' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Créer un compte' })).toBeVisible();
    await page.locator('.auth-home-btn').first().click();
    await expect(page).toHaveURL(/\/(index\.html)?$/);
    await page.goto(base + '/connexion.html');
    await page.getByRole('link', { name: 'Créer un compte' }).click();
    await expect(page.locator('#authStage')).toHaveAttribute('data-view', 'register');
    await page.close();
  }
});

test('auth rebalance: left block higher, right content lower, no duplicate button, readable dark logo', async ({ browser }) => {
  const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:4173';
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(base + '/connexion.html');
    const info = await page.evaluate(() => {
      const slide = document.querySelector('.auth-slide');
      const white = slide.querySelector('.auth-white-panel');
      const dark = slide.querySelector('.auth-dark-panel');
      const whiteLogo = white.querySelector('.auth-brand-name');
      const darkLogo = dark.querySelector('.auth-brand-name');
      const home = white.querySelector('.auth-home-btn');
      const switchLink = white.querySelector('.auth-switch');
      return {
        scroll: document.documentElement.scrollHeight - innerHeight,
        darkButtons: dark.querySelectorAll('.auth-dark-btn').length,
        whiteTop: Math.round(whiteLogo.getBoundingClientRect().top),
        darkTop: Math.round(darkLogo.getBoundingClientRect().top),
        homeTop: Math.round(home.getBoundingClientRect().top),
        switchBottom: Math.round(switchLink.getBoundingClientRect().bottom),
        darkNameColor: getComputedStyle(darkLogo).color,
        darkStrongColor: getComputedStyle(darkLogo.querySelector('strong')).color
      };
    });
    expect(info.scroll).toBeLessThanOrEqual(1);
    expect(info.darkButtons).toBe(0);
    expect(info.homeTop).toBeLessThan(info.whiteTop);
    expect(info.whiteTop).toBeLessThan(info.darkTop);
    expect(info.switchBottom).toBeLessThanOrEqual(height);
    expect(info.darkNameColor).toBe('rgb(255, 255, 255)');
    expect(info.darkStrongColor).toBe('rgb(230, 168, 37)');
    await expect(page.locator('.google-btn').first()).toBeDisabled();
    await expect(page.getByRole('link', { name: 'Créer un compte' })).toBeVisible();
    await page.close();
  }
});

test('auth layout never clips content or overlaps the footer at any resolution', async ({ browser }) => {
  const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:4173';
  for (const [width, height] of [[1440, 720], [1280, 720], [768, 1024], [375, 667]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    for (const name of ['connexion', 'inscription']) {
      await page.goto(base + '/' + name + '.html');
      const layout = await page.evaluate(() => {
        const stage = document.querySelector('.auth-stage');
        const main = document.querySelector('main');
        const footer = document.querySelector('footer');
        return {
          stageHeight: getComputedStyle(stage).height,
          stageOverflow: getComputedStyle(stage).overflow,
          mainBottom: main.getBoundingClientRect().bottom + scrollY,
          footerTop: footer.getBoundingClientRect().top + scrollY
        };
      });
      expect(layout.stageOverflow).not.toBe('hidden');
      expect(layout.mainBottom).toBeLessThanOrEqual(layout.footerTop + 1);
      await expect(page.locator('.search-form')).toBeHidden();
      await expect(page.locator('.main-nav')).toBeHidden();
      await expect(page.getByText('Paiements non activés')).toBeVisible();
      await expect(page.locator('.google-btn').first()).toBeDisabled();
      await expect(page.locator('#loginForm [name=identifier]')).toHaveValue('');
      expect(await page.locator('.auth-dark-panel').first().textContent()).not.toMatch(/suivi|récompense/i);
    }
    await page.goto(base + '/connexion.html');
    await expect(page.locator('.auth-dark-btn')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Créer un compte' })).toBeVisible();
    await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
    await expect(page).toHaveURL(/\/mot-de-passe-oublie\.html/);
    await expect(page.getByText(/n’est pas encore activée/)).toBeVisible();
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
  await page.route('**/api/catalog', (route) => route.fulfill({ json: { products: [
    { id: 'TEST_A', name: 'TEST_A', categorySlug: 'chaussures', description: 'TEST', price: 123 }
  ] } }));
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
test('order request retains its retry key and clears the cart only after success', async ({ page }) => {
  await page.route('**/api/catalog', (route) => route.fulfill({ json: { products: [
    { id: 'TEST_A', name: 'TEST_A', categorySlug: 'chaussures', price: 123 }
  ] } }));
  const keys = [];
  await page.route('**/api/orders', async (route) => {
    const body = route.request().postDataJSON();
    keys.push(body.requestKey);
    await route.fulfill(keys.length === 1
      ? { status: 503, json: { error: 'Service indisponible.' } }
      : { status: 201, json: { ref: 'CD-TEST' } });
  });
  await page.goto('/produit.html?id=TEST_A');
  await page.getByRole('button', { name: 'Ajouter au panier' }).click();
  await page.getByRole('link', { name: 'Voir le panier' }).click();
  const send = page.getByRole('button', { name: 'Envoyer une demande' });
  await send.click();
  await expect(page.getByRole('status')).toContainText('Service indisponible');
  await send.click();
  await expect(page.locator('#cartPageRoot')).toContainText('Demande reçue');
  expect(keys[0]).toBe(keys[1]);
  await page.reload();
  await expect(page.locator('#cartPageRoot')).toContainText('Votre panier est vide');
});
test('single rounded catalogue price, approximate search and product gallery', async ({ page }) => {
  const imagePaths = ['/api/catalog/images/TEST_A/0', '/api/catalog/images/TEST_A/1'];
  await page.route('**/api/catalog', (route) => route.fulfill({ json: { products: [
    { id: 'TEST_A', name: 'Baskets TEST_A', categorySlug: 'chaussures', price: 4346,
      audience: 'femme', shoeType: 'sneakers', imagePath: imagePaths[0], imagePaths,
      catalogPrices: [4057, 4346] }
  ] } }));
  await page.route('**/api/catalog/images/TEST_A/*', (route) => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="gold"/></svg>'
  }));
  await page.goto('/recherche.html?q=basktes');
  await expect(page.getByRole('heading', { name: 'Baskets TEST_A' })).toBeVisible();
  await page.goto('/produit.html?id=TEST_A');
  await expect(page.locator('.detail-price')).toContainText(/4[\\s\\u00a0\\u202f]?350 FCFA/);
  await expect(page.locator('.detail-info .order-events')).toHaveCount(0);
  await expect(page.locator('.detail-info')).toContainText('Sneakers · Femme');
  await page.locator('.catalogue-preview').nth(1).click();
  await expect(page.locator('.detail-visual img')).toHaveAttribute('src', imagePaths[1]);
});

test('shoe category separates audience and shoe models without guessing unknown records', async ({ page }) => {
  await page.route('**/api/catalog', (route) => route.fulfill({ json: { products: [
    { id: 'MEN_SPORT', name: 'Chaussures sport homme', categorySlug: 'chaussures', price: 1000, audience: 'homme', shoeType: 'sport' },
    { id: 'WOMEN_BALLET', name: 'Ballerines femme', categorySlug: 'chaussures', price: 2000, audience: 'femme', shoeType: 'ballerines' },
    { id: 'WOMEN_SNEAKER', name: 'Sneakers femme', categorySlug: 'chaussures', price: 3000, audience: 'femme', shoeType: 'sneakers' },
    { id: 'UNKNOWN_SHOE', name: 'Modèle à classer', categorySlug: 'chaussures', price: 4000 }
  ] } }));
  await page.goto('/categorie.html?cat=chaussures');
  await expect(page.locator('#catGrid .product-card')).toHaveCount(4);
  await page.getByRole('button', { name: 'Homme' }).click();
  await expect(page.locator('#catGrid .product-card')).toHaveCount(1);
  await expect(page.locator('#catGrid')).toContainText('Chaussures sport homme');
  await page.getByRole('button', { name: 'Femme' }).click();
  await expect(page.locator('#catGrid .product-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Ballerines', exact: true }).click();
  await expect(page.locator('#catGrid .product-card')).toHaveCount(1);
  await expect(page.locator('#catGrid')).toContainText('Ballerines femme');
});

test('Détails link navigates to the matching product page', async ({ page }) => {
  await page.route('**/api/catalog', (route) => route.fulfill({ json: { products: [
    { id: 'DETAIL_TEST', name: 'Produit test détails', categorySlug: 'chaussures',
      audience: 'homme', shoeType: 'mocassins', price: 1250 }
  ] } }));
  await page.goto('/categorie.html?cat=chaussures');
  await page.getByRole('link', { name: 'Détails' }).click();
  await expect(page).toHaveURL(/\\/produit\\.html\\?id=DETAIL_TEST$/);
  await expect(page.getByRole('heading', { name: 'Produit test détails' })).toBeVisible();
});
test('catalogue fields are rendered as text', async ({ page }) => {
  await page.route('**/api/catalog', async (route) => {
    const record = { id: 'TEST_X', name: '<img src=x onerror=alert(1)>', categorySlug: 'chaussures',
      description: '<script>alert(1)</script>' };
    await route.fulfill({ json: { products: [record] } });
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
    await expect(page.locator('footer')).toBeVisible();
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
