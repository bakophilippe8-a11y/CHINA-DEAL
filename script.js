(() => {
  'use strict';
  const domain = window.ChinaDealDomain;
  let storage = null;
  try { storage = window.localStorage; } catch { /* Storage may be blocked. */ }
  const cart = domain.createCartStore(storage);
  const catalog = domain.createHttpCatalogRepository();

  function updateBadge() {
    const count = cart.read().reduce((sum, item) => sum + item.qty, 0);
    document.querySelectorAll('.cart-badge').forEach((badge) => { badge.textContent = String(count); });
  }
  function notify(message) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      document.body.append(toast);
    }
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { toast.hidden = true; }, 3000);
  }
  function addToCart(product, qty = 1) {
    if (!product || !domain.validateProduct(product)) return;
    const previous = cart.read().find((item) => item.id === product.id)?.qty || 0;
    if (previous >= domain.MAX_QUANTITY) {
      notify('Quantité maximale atteinte dans le panier local.');
      return;
    }
    cart.add(product.id, qty);
    updateBadge();
    notify(cart.persistent() ? 'Sélection ajoutée au panier.' : 'Ajout temporaire au panier sur cette page.');
  }
  window.ChinaDeal = { domain, catalog, cart, updateBadge, notify, addToCart };
  updateBadge();
  window.addEventListener('storage', updateBadge);

  // Distinct "S'inscrire" / "Se connecter" for visitors, "Mon compte" / "Se déconnecter" for members.
  const DISPLAY_KEY = 'china_deal_account_name';
  function syncAuthHeader(profile) {
    const name = typeof profile === 'string'
      ? profile : (profile ? (profile.firstName || profile.name || '') : '');
    const active = Boolean(name);
    try {
      if (active) sessionStorage.setItem(DISPLAY_KEY, name);
      else sessionStorage.removeItem(DISPLAY_KEY);
    } catch { /* Storage may be blocked. */ }
    const label = document.getElementById('authHeaderLabel');
    if (label) {
      label.textContent = active ? 'Mon compte · ' + name : 'Mon compte';
      label.hidden = !active;
    }
    document.querySelectorAll('.auth-signup-link, .auth-login-link, .auth-guest-divider')
      .forEach((node) => { node.hidden = active; });
    document.querySelectorAll('.auth-member-link, .auth-member-divider, .auth-logout-btn')
      .forEach((node) => { node.hidden = !active; });
  }
  window.ChinaDeal.syncAuthHeader = syncAuthHeader;
  let accountName = '';
  try { accountName = sessionStorage.getItem(DISPLAY_KEY) || ''; } catch { /* Storage may be blocked. */ }
  syncAuthHeader(accountName || null);
  if (accountName || new URLSearchParams(window.location.search).has('bienvenue')) {
    fetch('/api/session', { credentials: 'same-origin', cache: 'no-store' })
      .then((response) => response.ok ? response.json() : { profile: null })
      .then((result) => syncAuthHeader(result.profile))
      .catch(() => syncAuthHeader(null));
  }
  document.getElementById('headerLogoutBtn')?.addEventListener('click', async () => {
    try {
      const response = await fetch('/api/logout', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok) throw Error('logout');
    } catch { notify('Déconnexion impossible. Réessaie.'); return; }
    syncAuthHeader(null);
    if (document.body.dataset.page === 'compte') window.location.href = 'index.html';
  });
  if (new URLSearchParams(window.location.search).has('bienvenue')) {
    notify(accountName
      ? 'Bienvenue ' + accountName + ' ! Votre compte est prêt.'
      : 'Bienvenue sur CHINA DEAL ! Votre compte est prêt.');
    const clean = new URL(window.location.href);
    clean.searchParams.delete('bienvenue');
    window.history.replaceState(null, '', clean);
  }

  // Preserve the directory link inside <noscript> when JavaScript is disabled.
  const triggerLink = document.querySelector('.categories-trigger');
  if (triggerLink) {
    const fallback = document.createElement('noscript');
    fallback.append(triggerLink.cloneNode(true));
    const button = document.createElement('button');
    button.type = 'button';
    button.className = triggerLink.className;
    button.append(...triggerLink.childNodes);
    button.setAttribute('aria-controls', 'categoryMenu');
    button.setAttribute('aria-expanded', 'false');
    triggerLink.replaceWith(fallback, button);
    const menu = document.createElement('div');
    menu.id = 'categoryMenu';
    menu.className = 'category-menu';
    menu.hidden = true;
    const list = document.createElement('ul');
    for (const cat of domainCategories()) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = 'categorie.html?cat=' + encodeURIComponent(cat.slug);
      a.textContent = cat.name;
      li.append(a);
      list.append(li);
    }
    const directory = document.createElement('a');
    directory.href = 'categories.html';
    directory.className = 'category-menu-all';
    directory.textContent = 'Voir le répertoire des catégories';
    menu.append(list, directory);
    button.parentElement.append(menu);
    function setOpen(open) {
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    }
    button.addEventListener('click', () => setOpen(menu.hidden));
    document.addEventListener('click', (event) => {
      if (!button.contains(event.target) && !menu.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !menu.hidden) { setOpen(false); button.focus(); }
    });
    document.addEventListener('focusin', (event) => {
      if (!button.contains(event.target) && !menu.contains(event.target)) setOpen(false);
    });
    window.addEventListener('pageshow', () => setOpen(false));
  }
  function domainCategories() { return domain.categories; }

  // Keep inactive slides out of keyboard navigation. Rotation is user controlled.
  const slider = document.getElementById('heroSlider');
  if (slider) {
    slider.classList.add('is-ready');
    const slides = [...slider.querySelectorAll('.hero-slide')];
    const dots = [...slider.querySelectorAll('.dot')];
    let current = 0;
    function show(index) {
      current = (index + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        slide.classList.toggle('active', i === current);
        slide.inert = i !== current;
        slide.setAttribute('aria-hidden', String(i !== current));
      });
      dots.forEach((dot, i) => {
        dot.classList.toggle('active', i === current);
        dot.setAttribute('aria-pressed', String(i === current));
      });
    }
    slider.querySelector('#sliderPrev')?.addEventListener('click', () => show(current - 1));
    slider.querySelector('#sliderNext')?.addEventListener('click', () => show(current + 1));
    dots.forEach((dot, i) => dot.addEventListener('click', () => show(i)));
    if (slides.length) show(0);
  }
})();
