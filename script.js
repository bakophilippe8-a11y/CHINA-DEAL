(() => {
  'use strict';
  const domain = window.ChinaDealDomain;
  let storage = null;
  try { storage = window.localStorage; } catch { /* Storage may be blocked. */ }
  const cart = domain.createCartStore(storage);
  const catalog = domain.createCatalogRepository();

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
