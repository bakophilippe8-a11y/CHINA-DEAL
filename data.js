window.CHINADEAL = (() => {
  'use strict';

  const CATEGORIES = [
    {
      slug: 'vetements-mode',
      name: 'Vêtements & Mode',
      shortDesc: 'Tenues tendance, casual, urbaines et élégantes pour homme et femme.',
      iconSvg: `<svg viewBox="0 0 64 52" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M32 13a4.8 4.8 0 1 0-4.8-4.8"/><path d="M32 13v5L55 37.5c2 1.6.9 4.8-1.7 4.8H10.7c-2.6 0-3.7-3.2-1.7-4.8L32 18"/></svg>`
    },
    {
      slug: 'chaussures',
      name: 'Chaussures',
      shortDesc: 'Sneakers confortables, chaussures de ville, sandales et modèles sport.',
      iconSvg: `<svg viewBox="0 0 72 52" fill="currentColor"><path d="M62 29.8c-5.8-1.2-11.2-3.4-16.2-7.4-4-3.2-7.5-7.4-10.2-11.5-.8-1.2-2.6-1-3.1.4-1.5 4.2-4.6 7-8.7 7.3-3.1.2-6.2-1-8.5-3.4-.9-.9-2.5-.6-3 .6-1.4 3.5-2.6 8.3-2.6 13.6v6.2c0 2.1 1.7 3.8 3.8 3.8h49c2.5 0 4.5-2 4.5-4.5v-.4c0-2.4-1.9-4.2-5-4.7Z"/><path d="M9.5 34.8h57" stroke="#f5f5f5" stroke-width="2.6"/><path d="M29 19l4.5 3M34 15.5l4.5 3M39 19l4.2 3M22 25.5c5.5 3.5 13 6.2 21.5 7" stroke="#f5f5f5" stroke-width="2.4" stroke-linecap="round"/><path d="M8.5 40.5h55c1.8 0 3.2-1.1 3.7-2.6H5.6c.4 1.5 1.5 2.6 2.9 2.6Z" fill="#0d0d0d"/></svg>`
    },
    {
      slug: 'telephones-accessoires',
      name: 'Téléphones & Accessoires',
      shortDesc: 'Écouteurs sans fil, chargeurs rapides, coques, batteries externes et câbles.',
      iconSvg: `<svg viewBox="0 0 48 58" fill="currentColor"><rect x="8" y="3" width="32" height="52" rx="5.5"/><rect x="12" y="9" width="24" height="36" rx="1.5" fill="#f5f5f5"/><rect x="19" y="5.5" width="10" height="1.8" rx=".9" fill="#f5f5f5"/><circle cx="24" cy="49.5" r="2.1" fill="#f5f5f5"/></svg>`
    },
    {
      slug: 'high-tech-audiovisuel',
      name: 'High-Tech & Audiovisuel',
      shortDesc: 'Casques audio, projecteurs, enceintes Bluetooth et gadgets connectés.',
      iconSvg: `<svg viewBox="0 0 64 56" fill="currentColor"><rect x="6" y="4" width="52" height="37" rx="4.5"/><rect x="11" y="9" width="42" height="27" rx="1.5" fill="#f5f5f5"/><polygon points="27,15 41,22.5 27,30" fill="#0d0d0d"/><rect x="27" y="41" width="10" height="6"/><rect x="19" y="47" width="26" height="4" rx="2"/></svg>`
    },
    {
      slug: 'cosmetiques-beaute',
      name: 'Cosmétiques & Beauté',
      shortDesc: 'Soins visage, sérums, parfums, routines hydratantes et accessoires beauté.',
      iconSvg: `<svg viewBox="0 0 58 58" fill="currentColor"><rect x="13" y="6" width="10" height="8" rx="1"/><rect x="10.5" y="16" width="15" height="36" rx="2.5"/><rect x="35" y="16" width="9" height="7" rx="1"/><rect x="31" y="25" width="17" height="27" rx="3"/><rect x="10.5" y="13.5" width="15" height="2" fill="#f5f5f5"/></svg>`
    },

  ];

  const CATALOG = [];

  const CART_KEY = 'china_deal_cart_v1';
  const USER_KEY = 'china_deal_user_v1';

  const formatPrice = (value) => `${Number(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

  function getCategoryBySlug(slug) {
    return CATEGORIES.find((c) => c.slug === slug) || null;
  }

  function getProductById(id) {
    return CATALOG.find((p) => p.id === Number(id)) || null;
  }

  function getCart() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    updateCartBadge();
  }

  function addToCart(productId, qty = 1) {
    const product = getProductById(productId);
    if (!product) return null;
    const cart = getCart();
    const existing = cart.find((item) => item.id === product.id);
    if (existing) {
      existing.qty += qty;
    } else {
      cart.push({ id: product.id, qty });
    }
    saveCart(cart);
    showToast(`${product.name} ajouté au panier`);
    return cart;
  }

  function updateCartQty(productId, delta) {
    const cart = getCart();
    const idx = cart.findIndex((i) => i.id === Number(productId));
    if (idx === -1) return cart;
    cart[idx].qty += delta;
    if (cart[idx].qty <= 0) cart.splice(idx, 1);
    saveCart(cart);
    return cart;
  }

  function removeFromCart(productId) {
    const cart = getCart().filter((i) => i.id !== Number(productId));
    saveCart(cart);
    return cart;
  }

  function clearCart() {
    saveCart([]);
  }

  function updateCartBadge() {
    const totalQty = getCart().reduce((sum, item) => sum + item.qty, 0);
    document.querySelectorAll('#cartCount, .cart-badge').forEach((el) => {
      el.textContent = String(totalQty);
    });
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    syncAuthLink();
  }

  function clearUser() {
    localStorage.removeItem(USER_KEY);
    syncAuthLink();
  }

  function syncAuthLink() {
    const user = getUser();
    const labelEl = document.getElementById('authHeaderLabel');
    if (labelEl) {
      labelEl.textContent = user ? user.name || user.email : "Se connecter / S'inscrire";
    }
  }

  let toastTimer = null;
  function showToast(message) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2600);
  }

  function renderProductCard(item) {
    const cat = getCategoryBySlug(item.categorySlug);
    return `
      <article class="product-card">
        <a href="produit.html?id=${item.id}" class="product-thumb" aria-label="Voir ${item.name}">
          <span class="product-badge">${item.badge}</span>
          <div class="product-thumb-icon">${cat ? cat.iconSvg : ''}</div>
        </a>
        <div class="product-info">
          <a href="categorie.html?cat=${item.categorySlug}" class="product-cat">${item.category}</a>
          <h3 class="product-title"><a href="produit.html?id=${item.id}">${item.name}</a></h3>
          <div class="product-price-row">
            <span class="product-price">${formatPrice(item.price)}</span>
            <span class="product-old-price">${formatPrice(item.oldPrice)}</span>
          </div>
          <div class="product-actions">
            <button class="btn-add-cart" type="button" data-add-id="${item.id}">Ajouter au panier</button>
            <a href="produit.html?id=${item.id}" class="btn-view-product" title="Voir la fiche produit">Détails</a>
          </div>
        </div>
      </article>
    `;
  }

  return {
    CATEGORIES,
    CATALOG,
    formatPrice,
    getCategoryBySlug,
    getProductById,
    getCart,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    updateCartBadge,
    getUser,
    saveUser,
    clearUser,
    syncAuthLink,
    showToast,
    renderProductCard
  };
})();
