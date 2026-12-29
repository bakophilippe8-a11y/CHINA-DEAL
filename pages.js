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
    const href = './produit.html?id=' + encodeURIComponent(product.id);
    const visual = link('', href, 'product-thumb');
    visual.setAttribute('aria-label', 'Voir ' + product.name);
    visual.append(productVisual(product, cat, 'product-thumb-icon'));
    const info = el('div', 'product-info');
    const title = el('h3', 'product-title');
    title.append(link(product.name, href, ''));
    const actions = el('div', 'product-actions');
    const add = el('button', 'btn-add-cart', 'Ajouter au panier');
    add.type = 'button';
    add.addEventListener('click', () => addToCart(product));
    actions.append(add, link('Détails', href, 'btn-view-product'));
    info.append(link(cat.name, 'categorie.html?cat=' + cat.slug, 'product-cat'), title);
    if (cat.slug === 'chaussures') {
      const labels = [d.shoeTypeLabel(product.shoeType), d.audienceLabel(product.audience)].filter(Boolean);
      if (labels.length) info.append(el('p', 'product-meta-labels', labels.join(' · ')));
    }
    if (product.reference) info.append(el('p', 'service-note', 'Réf. ' + product.reference));
    info.append(el('p', 'product-price', displayPrice(product)), actions);
    article.append(visual, info);
    return article;
  }
  function displayPrice(product) {
    return d.price(product.price);
  }
  function productVisual(product, cat, className) {
    if (!product.imagePath) return icon(cat, className);
    const img = el('img', 'catalogue-image');
    img.src = product.imagePath;
    img.alt = product.name;
    img.loading = 'lazy';
    img.addEventListener('error', () => img.replaceWith(icon(cat, className)), { once: true });
    return img;
  }
  function cards(root, products) {
    root.replaceChildren();
    let index = 0;
    const more = el('button', 'btn-view-product catalogue-more', 'Afficher davantage');
    more.type = 'button';
    function append() {
      more.remove();
      const end = Math.min(index + 48, products.length);
      root.append(...products.slice(index,end).map(card));
      index = end;
      if (index < products.length) root.append(more);
    }
    more.addEventListener('click', append);
    append();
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
    const shoeFilters = byId('shoeFilters');
    const slug = params.get('cat') || 'vetements-mode';
    const cat = d.category(slug);
    if (!cat) {
      byId('catTitle').textContent = 'Catégorie introuvable';
      byId('catDesc').textContent = 'Cette catégorie ne fait pas partie du catalogue.';
      byId('catCrumb').textContent = 'Catégorie introuvable';
      if (shoeFilters) shoeFilters.hidden = true;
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
    if (shoeFilters) {
      shoeFilters.hidden = slug !== 'chaussures';
      shoeFilters.replaceChildren();
    }
    try {
      const allItems = (await catalog.list()).filter((p) => p.categorySlug === slug);
      if (slug !== 'chaussures' || !shoeFilters) {
        byId('catCountLabel').textContent = allItems.length + ' référence' + (allItems.length > 1 ? 's' : '') +
          ' publiée' + (allItems.length > 1 ? 's' : '');
        if (allItems.length) cards(root, allItems); else catalogEmpty(root, true);
        return;
      }

      const audienceOptions = [
        { value: 'all', label: 'Tous' },
        { value: 'homme', label: 'Homme' },
        { value: 'femme', label: 'Femme' },
        { value: 'unisexe', label: 'Unisexe' }
      ];
      const typeOptions = [
        { value: 'all', label: 'Tous les modèles' },
        { value: 'sneakers', label: 'Sneakers' },
        { value: 'sport', label: 'Chaussures de sport' },
        { value: 'ballerines', label: 'Ballerines' },
        { value: 'tissees', label: 'Chaussures tissées' },
        { value: 'mocassins', label: 'Mocassins' },
        { value: 'ville', label: 'Chaussures de ville' },
        { value: 'sandales', label: 'Sandales et claquettes' },
        { value: 'autres', label: 'Autres modèles' }
      ];
      let selectedAudience = audienceOptions.some((o) => o.value === params.get('audience'))
        ? (params.get('audience') || 'all') : 'all';
      let selectedType = typeOptions.some((o) => o.value === params.get('type'))
        ? (params.get('type') || 'all') : 'all';

      function updateAddress() {
        const url = new URL(location.href);
        if (selectedAudience === 'all') url.searchParams.delete('audience');
        else url.searchParams.set('audience', selectedAudience);
        if (selectedType === 'all') url.searchParams.delete('type');
        else url.searchParams.set('type', selectedType);
        history.replaceState(null, '', url);
      }
      function filterGroup(label, options, selected, onSelect) {
        const group = el('div', 'shoe-filter-group');
        group.append(el('span', 'shoe-filter-heading', label));
        const choices = el('div', 'filter-pills');
        options.forEach((option) => {
          const button = el('button', 'filter-pill' + (selected === option.value ? ' active' : ''), option.label);
          button.type = 'button';
          button.setAttribute('aria-pressed', String(selected === option.value));
          button.addEventListener('click', () => onSelect(option.value));
          choices.append(button);
        });
        group.append(choices);
        return group;
      }
      function renderShoes() {
        shoeFilters.replaceChildren(
          filterGroup('Pour qui ?', audienceOptions, selectedAudience, (value) => {
            selectedAudience = value; updateAddress(); renderShoes();
          }),
          filterGroup('Type de chaussures', typeOptions, selectedType, (value) => {
            selectedType = value; updateAddress(); renderShoes();
          })
        );
        const filtered = allItems.filter((p) =>
          (selectedAudience === 'all' || p.audience === selectedAudience) &&
          (selectedType === 'all' || p.shoeType === selectedType));
        byId('catCountLabel').textContent = filtered.length + ' référence' + (filtered.length > 1 ? 's' : '') +
          ' affichée' + (filtered.length > 1 ? 's' : '');
        if (filtered.length) cards(root, filtered);
        else state(root, 'Aucune chaussure trouvée',
          'Aucune référence ne correspond à ces filtres pour le moment. Les modèles sans classification confirmée restent visibles dans « Tous ». ',
          link('Réinitialiser les filtres', 'categorie.html?cat=chaussures'));
      }
      renderShoes();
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
      const visual = el('div', 'detail-visual');
      visual.append(productVisual(product, cat, 'detail-icon'));
      const info = el('div', 'detail-info');
      info.append(link(cat.name, 'categorie.html?cat=' + cat.slug, 'product-cat'),
        el('h1', '', product.name), el('p', 'detail-price', displayPrice(product)),
        el('p', 'detail-desc', product.description));
      if (cat.slug === 'chaussures') {
        const labels = [d.shoeTypeLabel(product.shoeType), d.audienceLabel(product.audience)].filter(Boolean);
        if (labels.length) info.append(el('p', 'product-meta-labels', labels.join(' · ')));
      }
      if (product.reference) info.append(el('p', 'service-note', 'Référence fournisseur : ' + product.reference));
      if (product.imagePaths.length > 1) {
        const gallery = el('div', 'catalogue-gallery');
        product.imagePaths.forEach((src, i) => {
          const btn = el('button', 'catalogue-preview');
          btn.type = 'button';
          const img = el('img', 'catalogue-image');
          img.src = src; img.alt = 'Vue ' + (i+1);
          btn.append(img);
          btn.addEventListener('click', () => visual.replaceChildren(productVisual({ ...product, imagePath: src }, cat, 'detail-icon')));
          gallery.append(btn);
        });
        info.append(gallery);
      }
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
      info.append(actions, el('p', 'service-note', 'Une demande peut être envoyée depuis le panier. Le paiement en ligne est indisponible.'));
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
        if (product) info.append(el('span', '', displayPrice(product)));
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
      root.replaceChildren(list);
      const selected = entries.map((entry) => ({ ...entry, product: products.find((p) => p.id === entry.id) }));
      const ready = selected.every((entry) => entry.product && entry.product.price !== null);
      if (ready && selected.length <= 50) {
        const total = selected.reduce((sum, entry) => sum + entry.product.price * entry.qty, 0);
        root.append(el('p', 'product-price', 'Sous-total des articles : ' + d.price(total)),
          el('p', 'service-note', 'La disponibilité, les frais éventuels et le délai restent à confirmer par l’équipe. Aucun paiement en ligne. Aucune commande ferme à cette étape.'));
        const send = el('button', 'btn-gold-pill', 'Envoyer une demande');
        send.type = 'button';
        const status = el('p', 'service-note');
        status.setAttribute('role', 'status');
        const fingerprint = JSON.stringify(selected.map((e) => [e.id, e.qty, e.product.price]));
        let key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
        try {
          const saved = JSON.parse(sessionStorage.getItem('china_deal_request') || 'null');
          if (saved?.fingerprint === fingerprint && /^[a-f0-9]{32}$/.test(saved.key)) key = saved.key;
          sessionStorage.setItem('china_deal_request', JSON.stringify({ fingerprint, key }));
        } catch { /* A retry in this view still uses the same key. */ }
        send.addEventListener('click', async () => {
          send.disabled = true;
          try {
            const response = await fetch('/api/orders', { method: 'POST', credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ requestKey: key, items: selected.map((e) => ({ id: e.id, qty: e.qty, price: e.product.price })) }) });
            const result = await response.json();
            if (response.status === 401) {
              status.replaceChildren(link('Se connecter ou s’inscrire', 'connexion.html', 'btn-view-product'));
              return;
            }
            if (!response.ok) throw Error(result.error || 'Demande impossible.');
            try { sessionStorage.removeItem('china_deal_request'); } catch { /* Storage may be blocked. */ }
            for (const entry of selected) {
              const current = cart.read().find((item) => item.id === entry.id);
              if (current) cart.set(entry.id, current.qty - entry.qty);
            }
            updateBadge();
            state(root, 'Demande reçue', 'Référence ' + result.ref + ' · En attente de confirmation.',
              link('Voir mes commandes', 'compte.html', 'btn-view-product'));
          } catch (error) { status.textContent = error.message || 'Envoi impossible. Réessaie.'; }
          finally { send.disabled = false; }
        });
        root.append(send, status);
      } else root.append(el('p', 'service-note', 'Retirez les références indisponibles ou dont le prix reste à confirmer avant d’envoyer une demande.'));
      if (!cart.persistent()) root.append(el('p', 'service-note', 'Le stockage local est indisponible. Cette sélection peut être perdue en quittant la page.'));
    } catch { failure(root, cartPage); }
  }

  const routes = { categories, categorie: categoryPage, offres: offers, recherche: searchPage, produit: productPage, panier: cartPage };
  if (routes[page]) routes[page]();
  if (page === 'panier') window.addEventListener('storage', cartPage);
})();
