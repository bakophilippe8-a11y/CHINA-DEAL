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
    {
      slug: 'maison-deco',
      name: 'Maison & Déco',
      shortDesc: 'Luminaires LED, rangements pratiques et objets déco pour sublimer votre intérieur.',
      iconSvg: `<svg viewBox="0 0 60 56" fill="currentColor"><path d="M30 4 4 26h8v24a2 2 0 0 0 2 2h10V36h12v16h10a2 2 0 0 0 2-2V26h8L30 4Z"/></svg>`
    },
    {
      slug: 'sport-loisirs',
      name: 'Sport & Loisirs',
      shortDesc: 'Équipements sportifs, ballons, montres connectées et accessoires fitness.',
      iconSvg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9.2"/><polygon points="12,7.2 15.8,9.9 14.3,14.5 9.7,14.5 8.2,9.9" fill="currentColor"/><path d="M12 2.8v4.4M19.8 7.5l-4 2.4M17.3 19.6l-3-5.1M6.7 19.6l3-5.1M4.2 7.5l4 2.4"/></svg>`
    },
    {
      slug: 'divers',
      name: 'Divers',
      shortDesc: 'Idées cadeaux, accessoires de voyage et bonnes affaires du quotidien.',
      iconSvg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 7h-2.17a3 3 0 0 0-5.83-1.45A3 3 0 0 0 6.17 7H4a1.5 1.5 0 0 0-1.5 1.5v2A1 1 0 0 0 3.5 11.5h7.75V7h1.5v4.5h7.75a1 1 0 0 0 1-1v-2A1.5 1.5 0 0 0 20 7ZM9 5.5A1.5 1.5 0 0 1 10.5 7H7.76A1.5 1.5 0 0 1 9 5.5Zm6 0A1.5 1.5 0 0 1 16.24 7H13.5A1.5 1.5 0 0 1 15 5.5ZM4 13v6.5A1.5 1.5 0 0 0 5.5 21h5.75v-8H4Zm8.75 8h5.75a1.5 1.5 0 0 0 1.5-1.5V13h-7.25v8Z"/></svg>`
    }
  ];

  const CATALOG = [
    {
      id: 1,
      name: 'Veste urbaine slim fit',
      categorySlug: 'vetements-mode',
      category: 'Vêtements & Mode',
      price: 14500,
      oldPrice: 19000,
      badge: '-24%',
      stock: 'En stock',
      desc: 'Coupe moderne légère et respirante, idéale pour un style urbain soigné au quotidien.',
      specs: ['Matière : Coton / Polyester respirant', 'Tailles : M, L, XL, XXL', 'Couleur : Noir / Détails dorés']
    },
    {
      id: 2,
      name: 'Ensemble casual coton premium',
      categorySlug: 'vetements-mode',
      category: 'Vêtements & Mode',
      price: 12000,
      oldPrice: 15500,
      badge: 'Tendance',
      stock: 'En stock',
      desc: 'Ensemble deux pièces doux et confortable adapté au climat du Burkina Faso.',
      specs: ['Matière : 100% coton peigné', 'Entretien : Lavable en machine', 'Coupe : Standard confortable']
    },
    {
      id: 3,
      name: 'Sneakers Running Air Black',
      categorySlug: 'chaussures',
      category: 'Chaussures',
      price: 16500,
      oldPrice: 22000,
      badge: '-25%',
      stock: 'En stock',
      desc: 'Semelle amortissante légère et tige maille respirante pour la marche comme le sport.',
      specs: ['Pointures : 40 à 45', 'Semelle : Mousse EVA antidérapante', 'Style : Running / Streetwear']
    },
    {
      id: 4,
      name: 'Chaussures de ville cuir noir',
      categorySlug: 'chaussures',
      category: 'Chaussures',
      price: 21000,
      oldPrice: 26000,
      badge: 'Top vente',
      stock: 'En stock',
      desc: 'Finitions soignées, confort longue durée pour le bureau et les cérémonies.',
      specs: ['Pointures : 39 à 44', 'Dessus : Similicuir premium', 'Semelle : Caoutchouc résistant']
    },
    {
      id: 5,
      name: 'Écouteurs sans fil Pro BT 5.3',
      categorySlug: 'telephones-accessoires',
      category: 'Téléphones & Accessoires',
      price: 8500,
      oldPrice: 12000,
      badge: '-29%',
      stock: 'En stock',
      desc: 'Son clair, connexion instantanée Bluetooth 5.3 et boîtier de charge compact.',
      specs: ['Autonomie : jusqu’à 24h avec boîtier', 'Connectivité : Bluetooth 5.3', 'Micro intégré pour appels']
    },
    {
      id: 6,
      name: 'Chargeur rapide 65W USB-C',
      categorySlug: 'telephones-accessoires',
      category: 'Téléphones & Accessoires',
      price: 7000,
      oldPrice: 9500,
      badge: 'Nouveau',
      stock: 'En stock',
      desc: 'Recharge ultra rapide et sécurisée pour smartphones, tablettes et ordinateurs portables.',
      specs: ['Puissance : 65W GaN', 'Ports : 2× USB-C + 1× USB-A', 'Protection : Surtension & surchauffe']
    },
    {
      id: 7,
      name: 'Casque audio studio Bluetooth',
      categorySlug: 'high-tech-audiovisuel',
      category: 'High-Tech & Audiovisuel',
      price: 19500,
      oldPrice: 25000,
      badge: '-22%',
      stock: 'En stock',
      desc: 'Coussinets ergonomiques enveloppants, basses profondes et finition noir & or.',
      specs: ['Autonomie : 35h d’écoute', 'Mode : Sans fil & filaire 3.5mm', 'Pliable pour transport facile']
    },
    {
      id: 8,
      name: 'Mini projecteur HD Wi-Fi',
      categorySlug: 'high-tech-audiovisuel',
      category: 'High-Tech & Audiovisuel',
      price: 42000,
      oldPrice: 54000,
      badge: 'Promo',
      stock: 'Stock limité',
      desc: 'Transformez votre salon en cinéma grâce à la projection grand écran et le Wi-Fi intégré.',
      specs: ['Résolution : 1080p supportée', 'Entrées : HDMI, USB, Wi-Fi', 'Taille d’écran : 40" à 120"']
    },
    {
      id: 9,
      name: 'Coffret soins hydratants éclat',
      categorySlug: 'cosmetiques-beaute',
      category: 'Cosmétiques & Beauté',
      price: 9500,
      oldPrice: 13000,
      badge: '-27%',
      stock: 'En stock',
      desc: 'Routine complète nettoyage, hydratation et éclat conçue pour les peaux mixtes à sèches.',
      specs: ['Contenu : 4 flacons essentiels', 'Usage : Matin & soir', 'Convient à tous types de peau']
    },
    {
      id: 10,
      name: 'Sérum vitamine C 30ml',
      categorySlug: 'cosmetiques-beaute',
      category: 'Cosmétiques & Beauté',
      price: 6500,
      oldPrice: 8500,
      badge: 'Populaire',
      stock: 'En stock',
      desc: 'Formule légère antioxydante pour illuminer le teint et lisser le grain de peau.',
      specs: ['Contenance : 30 ml', 'Application : Flacon compte-gouttes', 'Texture non grasse']
    },
    {
      id: 11,
      name: 'Lampe LED moderne dorée',
      categorySlug: 'maison-deco',
      category: 'Maison & Déco',
      price: 11500,
      oldPrice: 15000,
      badge: '-23%',
      stock: 'En stock',
      desc: 'Éclairage d’ambiance tactile avec finition métal doré élégante pour salon ou chambre.',
      specs: ['3 intensités lumineuses', 'Rechargeable USB-C', 'Autonomie : 12h']
    },
    {
      id: 12,
      name: 'Organisateur multifonction 3 niveaux',
      categorySlug: 'maison-deco',
      category: 'Maison & Déco',
      price: 8000,
      oldPrice: 10500,
      badge: 'Pratique',
      stock: 'En stock',
      desc: 'Gain de place immédiat pour cuisine, salle de bain ou bureau avec montage facile.',
      specs: ['Structure : Acier laqué + plateaux ABS', '3 niveaux spacieux', 'Nettoyage facile']
    },
    {
      id: 13,
      name: 'Ballon de football pro cousu main',
      categorySlug: 'sport-loisirs',
      category: 'Sport & Loisirs',
      price: 7500,
      oldPrice: 10000,
      badge: 'Sport',
      stock: 'En stock',
      desc: 'Excellente tenue de pression et résistance optimale sur gazon comme terrain sec.',
      specs: ['Taille : Officielle n°5', 'Coutures renforcées', 'Revêtement PU haute durabilité']
    },
    {
      id: 14,
      name: 'Montre connectée étanche',
      categorySlug: 'sport-loisirs',
      category: 'Sport & Loisirs',
      price: 15500,
      oldPrice: 21000,
      badge: '-26%',
      stock: 'En stock',
      desc: 'Suivez vos pas, votre rythme cardiaque et vos notifications directement au poignet.',
      specs: ['Écran : HD tactile couleur', 'Étanchéité : IP67', 'Compatible Android & iOS']
    },
    {
      id: 15,
      name: 'Coffret cadeau accessoires voyage',
      categorySlug: 'divers',
      category: 'Divers',
      price: 10000,
      oldPrice: 13500,
      badge: 'Idée cadeau',
      stock: 'En stock',
      desc: 'Trousses de rangement, étiquettes bagage et essentiels pratiques pour vos déplacements.',
      specs: ['Set de 6 pièces assorties', 'Tissu imperméable résistant', 'Couleur : Noir & or']
    }
  ];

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
