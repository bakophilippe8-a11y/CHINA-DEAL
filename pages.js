(() => {
  'use strict';
  const { domain: d, catalog, cart, updateBadge, notify, addToCart } = window.ChinaDeal;
  const page = document.body.dataset.page;
  const params = new URLSearchParams(location.search);
  const byId = (id) => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function link(text, href, className = 'btn-gold-pill') {
    const node = el('a', className, text);
    node.href = href;
    return node;
  }
  function icon(cat, className) {
    const node = el('div', className);
    // SVGs come exclusively from the bundled, trusted category definitions.
    node.innerHTML = cat.iconSvg;
    node.querySelector('svg')?.setAttribute('aria-hidden', 'true');
    return node;
  }
  function state(root, title, message, action) {
    root.replaceChildren();
    const box = el('div', 'empty-state');
    box.append(el(root.id === 'productDetailRoot' ? 'h1' : 'h2', '', title), el('p', '', message));
    if (action) box.append(action);
    root.append(box);
  }
  function failure(root, retry) {
    const button = el('button', 'btn-gold-pill', 'Réessayer');
    button.type = 'button';
    button.addEventListener('click', retry);
    state(root, 'Chargement impossible', 'Le catalogue ne peut pas être chargé pour le moment.', button);
  }
  function card(product) {
    const cat = d.category(product.categorySlug);
    const article = el('article', 'product-card');
    const href = 'produit.html?id=' + encodeURIComponent(product.id);
    const visual = link('', href, 'product-thumb');
    visual.setAttribute('aria-label', 'Voir ' + product.name);
    visual.append(icon(cat, 'product-thumb-icon'));
    const info = el('div', 'product-info');
    const title = el('h3', 'product-title');
    title.append(link(product.name, href, ''));
    const actions = el('div', 'product-actions');
    const add = el('button', 'btn-add-cart', 'Ajouter au panier');
    add.type = 'button';
    add.addEventListener('click', () => addToCart(product));
    actions.append(add, link('Détails', href, 'btn-view-product'));
    info.append(link(cat.name, 'categorie.html?cat=' + cat.slug, 'product-cat'),
      title, el('p', 'product-price', d.price(product.price)), actions);
    article.append(visual, info);
    return article;
  }
  function cards(root, products) {
    root.replaceChildren(...products.map(card));
  }
  function catalogEmpty(root, filtered = false) {
    state(root, filtered ? 'Aucune référence dans cette catégorie' : 'Catalogue en préparation',
      'Les références seront affichées après vérification des informations fournisseurs.',
      link('Voir les catégories', 'categories.html'));
  }
  async function categories() {
    const root = byId('allCatsGrid');
    try {
      const products = await catalog.list();
      root.replaceChildren(...d.categories.map((cat) => {
        const a = link('', 'categorie.html?cat=' + cat.slug, 'cat-directory-card');
        const count = products.filter((p) => p.categorySlug === cat.slug).length;
        a.append(icon(cat, 'cat-directory-icon'), el('h2', '', cat.name),
          el('p', '', cat.shortDesc), el('span', 'cat-count-pill', count + ' référence' + (count > 1 ? 's' : '')));
        return a;
      }));
    } catch { failure(root, categories); }
  }
  async function categoryPage() {
    const root = byId('catGrid');
    const slug = params.get('cat') || 'vetements-mode';
    const cat = d.category(slug);
    if (!cat) {
      byId('catTitle').textContent = 'Catégorie introuvable';
      byId('catDesc').textContent = 'Cette catégorie ne fait pas partie du catalogue.';
      byId('catCrumb').textContent = 'Catégorie introuvable';
      state(root, 'Catégorie introuvable', 'Choisissez une catégorie dans le répertoire.', link('Voir les catégories', 'categories.html'));
      return;
    }
    document.title = cat.name + ' — CHINA DEAL';
    byId('catTitle').textContent = cat.name;
    byId('catCrumb').textContent = cat.name;
    byId('catDesc').textContent = cat.shortDesc;
    byId('otherCatLinks').replaceChildren(...d.categories.map((c) => {
      const a = link(c.name, 'categorie.html?cat=' + c.slug, 'filter-pill' + (c === cat ? ' active' : ''));
      if (c === cat) a.setAttribute('aria-current', 'page');
      return a;
    }));
    try {
      const items = (await catalog.list()).filter((p) => p.categorySlug === slug);
      byId('catCountLabel').textContent = items.length + ' référence' + (items.length > 1 ? 's' : '') + ' publiée' + (items.length > 1 ? 's' : '');
      if (items.length) cards(root, items); else catalogEmpty(root, true);
    } catch { failure(root, categoryPage); }
  }
  async function offers() {
    const root = byId('offersGrid');
    const filters = byId('offerFilters');
    const sort = byId('offerSort');
    let selected = 'all';
    try {
      const products = await catalog.list();
      const buttons = [{ slug: 'all', name: 'Tout voir' }, ...d.categories].map((cat) => {
        const button = el('button', 'filter-pill', cat.name);
        button.type = 'button';
        button.addEventListener('click', () => { selected = cat.slug; render(); });
        return { button, slug: cat.slug };
      });
      function render() {
        buttons.forEach(({ button, slug }) => {
          button.classList.toggle('active', selected === slug);
          button.setAttribute('aria-pressed', String(selected === slug));
        });
        const items = products.filter((p) => selected === 'all' || p.categorySlug === selected);
        if (sort.value !== 'default') items.sort((a, b) => {
          if (a.price === null) return b.price === null ? 0 : 1;
          if (b.price === null) return -1;
          return sort.value === 'asc' ? a.price - b.price : b.price - a.price;
        });
        if (items.length) cards(root, items); else catalogEmpty(root, selected !== 'all');
      }
      filters.replaceChildren(...buttons.map((entry) => entry.button));
      sort.addEventListener('change', render);
      render();
    } catch { failure(root, offers); }
  }
  async function searchPage() {
    const root = byId('searchResultsRoot');
    const q = (params.get('q') || '').trim().slice(0, 200);
    byId('searchInput').value = q;
    byId('searchTitle').textContent = q ? 'Résultats pour « ' + q + ' »' : 'Tout le catalogue';
    try {
      const items = d.search(await catalog.list(), q);
      const cats = q ? d.categories.filter((c) => d.normalize(c.name).includes(d.normalize(q))) : [];
      byId('searchSubtitle').textContent = items.length + ' référence' + (items.length > 1 ? 's' : '') + ' trouvée' + (items.length > 1 ? 's' : '') + '.';
      root.replaceChildren();
      if (cats.length) {
        const group = el('div', 'filter-pills');
        cats.forEach((c) => group.append(link(c.name, 'categorie.html?cat=' + c.slug, 'filter-pill')));
        root.append(el('h2', '', 'Catégories correspondantes'), group);
      }
      if (items.length) {
        const grid = el('section', 'products-grid');
        cards(grid, items);
        root.append(grid);
      } else {
        const result = el('div');
        root.append(result);
        state(result, 'Aucune référence trouvée', q ? 'Essayez un autre terme ou explorez les catégories.' :
          'Le catalogue est en préparation.', link('Voir les catégories', 'categories.html'));
      }
    } catch { failure(root, searchPage); }
  }
  async function productPage() {
    const root = byId('productDetailRoot');
    const relatedSection = byId('relatedGrid').closest('section');
    relatedSection.hidden = true;
    try {
      const product = await catalog.get(params.get('id'));
      if (!product) {
        document.title = 'Produit indisponible — CHINA DEAL';
        byId('prodCrumb').textContent = 'Produit indisponible';
        state(root, 'Fiche produit indisponible', 'Cette référence ne figure pas dans le catalogue publié.', link('Voir les catégories', 'categories.html'));
        return;
      }
      const cat = d.category(product.categorySlug);
      document.title = product.name + ' — CHINA DEAL';
      byId('prodCatCrumb').textContent = cat.name;
      byId('prodCatCrumb').href = 'categorie.html?cat=' + cat.slug;
      byId('prodCrumb').textContent = product.name;
      const layout = el('div', 'product-detail-layout');
      const visual = icon(cat, 'detail-visual');
      const info = el('div', 'detail-info');
      info.append(link(cat.name, 'categorie.html?cat=' + cat.slug, 'product-cat'),
        el('h1', '', product.name), el('p', 'detail-price', d.price(product.price)),
        el('p', 'detail-desc', product.description));
      const actions = el('div', 'detail-actions');
      const picker = el('div', 'qty-picker');
      const minus = el('button', '', '−');
      const plus = el('button', '', '+');
      const value = el('span', '', '1');
      minus.type = plus.type = 'button';
      minus.setAttribute('aria-label', 'Diminuer la quantité');
      plus.setAttribute('aria-label', 'Augmenter la quantité');
      value.setAttribute('aria-live', 'polite');
      let qty = 1;
      function sync() {
        value.textContent = String(qty);
        minus.disabled = qty <= 1;
        plus.disabled = qty >= d.MAX_QUANTITY;
      }
      minus.addEventListener('click', () => { qty = Math.max(1, qty - 1); sync(); });
      plus.addEventListener('click', () => { qty = Math.min(d.MAX_QUANTITY, qty + 1); sync(); });
      sync();
      picker.append(minus, value, plus);
      const add = el('button', 'btn-gold-pill', 'Ajouter au panier');
      add.type = 'button';
      add.addEventListener('click', () => addToCart(product, qty));
      actions.append(picker, add, link('Voir le panier', 'panier.html', 'btn-view-product'));
      info.append(actions, el('p', 'service-note', 'La commande et le paiement ne sont pas encore activés.'));
      layout.append(visual, info);
      root.replaceChildren(layout);
      const related = (await catalog.list()).filter((p) => p.id !== product.id && p.categorySlug === cat.slug).slice(0, 4);
      if (related.length) {
        cards(byId('relatedGrid'), related);
        relatedSection.hidden = false;
      }
    } catch { failure(root, productPage); }
  }
  async function cartPage() {
    const root = byId('cartPageRoot');
    try {
      const products = await catalog.list();
      const entries = cart.read();
      if (!entries.length) {
        state(root, 'Votre panier est vide', 'Explorez les catégories du catalogue.', link('Voir les catégories', 'categories.html'));
        return;
      }
      const list = el('div', 'cart-list-card');
      entries.forEach((entry) => {
        const product = products.find((p) => p.id === entry.id);
        const row = el('div', 'cart-row');
        const info = el('div', 'cart-item-info');
        info.append(product ? link(product.name, 'produit.html?id=' + encodeURIComponent(product.id), '') :
          el('strong', '', 'Référence indisponible'));
        if (product) info.append(el('span', '', d.price(product.price)));
        const quantity = el('div', 'cart-qty');
        for (const delta of [-1, 1]) {
          const btn = el('button', 'qty-btn', delta < 0 ? '−' : '+');
          btn.type = 'button';
          btn.setAttribute('aria-label', delta < 0 ? 'Diminuer la quantité' : 'Augmenter la quantité');
          btn.disabled = !product || (delta > 0 && entry.qty >= d.MAX_QUANTITY);
          btn.addEventListener('click', () => {
            cart.set(entry.id, entry.qty + delta);
            updateBadge();
            cartPage();
          });
          quantity.append(btn, ...(delta < 0 ? [el('strong', '', String(entry.qty))] : []));
        }
        const remove = el('button', 'btn-remove', 'Retirer');
        remove.type = 'button';
        remove.addEventListener('click', () => {
          cart.remove(entry.id);
          updateBadge();
          notify('Référence retirée du panier.');
          cartPage();
        });
        row.append(info, quantity, remove);
        list.append(row);
      });
      root.replaceChildren(list, el('p', 'service-note', 'Le panier est une sélection locale. La commande et le paiement ne sont pas encore activés.'));
      if (!cart.persistent()) root.append(el('p', 'service-note', 'Le stockage local est indisponible. Cette sélection peut être perdue en quittant la page.'));
    } catch { failure(root, cartPage); }
  }

  const routes = { categories, categorie: categoryPage, offres: offers, recherche: searchPage, produit: productPage, panier: cartPage };
  if (routes[page]) routes[page]();
  if (page === 'panier') window.addEventListener('storage', cartPage);
})();
