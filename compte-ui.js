(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const commerce = window.ChinaDealCommerce;
  const status = byId('accountStatus');
  const welcome = byId('accountWelcome');
  const loginLink = byId('accountLoginLink');
  const logoutBtn = byId('logoutBtn');
  const profileForm = byId('profileForm');
  const ordersRoot = byId('ordersRoot');
  const referralRoot = byId('referralRoot');
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const panels = { infos: byId('panelInfos'), commandes: byId('panelCommandes'), parrainage: byId('panelParrainage') };
  const fields = ['lastName', 'firstName', 'phone', 'email', 'city', 'neighborhood', 'address'];
  let current = null;

  document.querySelectorAll('.profile-fields').forEach((target) => {
    target.append(byId('profileFieldsTemplate').content.cloneNode(true));
  });

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('account-error', error);
  }
  function price(value) {
    return value == null ? 'Prix à confirmer' : new Intl.NumberFormat('fr-FR').format(value) + ' FCFA';
  }
  function dateText(ms) {
    return ms ? new Date(ms).toLocaleDateString('fr-FR', { timeZone: 'Africa/Ouagadougou' }) : '';
  }
  async function request(url, method = 'GET', data) {
    let response;
    try {
      response = await fetch(url, {
        method, credentials: 'same-origin', cache: 'no-store',
        signal: AbortSignal.timeout(method === 'GET' ? 10000 : 30000),
        ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {})
      });
    } catch { throw Error('Service des comptes inaccessible. Réessaie plus tard.'); }
    let result;
    try { result = await response.json(); }
    catch { throw Error('Service des comptes indisponible sur cet hébergement.'); }
    if (!response.ok) throw Error(result.error || 'Une erreur est survenue.');
    return result;
  }
  function showTab(name) {
    tabs.forEach((tab) => {
      const active = tab.dataset.panel === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    Object.entries(panels).forEach(([key, panel]) => { panel.hidden = key !== name; });
  }
  tabs.forEach((tab) => tab.addEventListener('click', () => showTab(tab.dataset.panel)));

  function setGuest() {
    current = null;
    welcome.textContent = 'Connecte-toi pour retrouver tes informations, tes commandes et ton parrainage.';
    loginLink.hidden = false;
    logoutBtn.hidden = true;
    tabs.forEach((tab) => { tab.disabled = true; });
    Object.values(panels).forEach((panel) => { panel.hidden = true; });
    ordersRoot.replaceChildren();
    referralRoot.replaceChildren();
    message('Connecte-toi ou crée un compte pour accéder à ton espace.');
  }
  function phoneChanged() {
    const changed = Boolean(current && (profileForm.elements.phone.value.trim() !== current.phone ||
      profileForm.elements.email.value.trim() !== current.email));
    byId('currentPasswordField').hidden = !changed;
    profileForm.elements.password.required = changed;
    if (!changed) profileForm.elements.password.value = '';
  }
  function renderProfile(profile) {
    current = profile;
    if (window.ChinaDeal?.syncAuthHeader) window.ChinaDeal.syncAuthHeader(profile);
    fields.forEach((key) => { profileForm.elements[key].value = profile[key] || ''; });
    profileForm.elements.password.value = '';
    phoneChanged();
    welcome.textContent = 'Bonjour ' + profile.firstName + ' ' + profile.lastName + '.';
    loginLink.hidden = true;
    logoutBtn.hidden = false;
    tabs.forEach((tab) => { tab.disabled = false; });
    Object.entries(panels).forEach(([key, panel]) => { panel.hidden = key !== 'infos'; });
    showTab('infos');
  }

  function statusLabel(status) {
    if (status === 'en_attente') return 'En attente de confirmation';
    const step = commerce.ORDER_STEPS.find((s) => s.status === status);
    if (step) return step.label;
    return status === 'annulee' ? 'Commande annulée' : status;
  }
  function renderOrders(orders) {
    ordersRoot.replaceChildren();
    ordersRoot.append(el('h2', '', 'Mes commandes'));
    if (!orders.length) {
      const empty = el('div', 'content-card empty-state');
      empty.append(el('h3', '', 'Aucune commande pour le moment'),
        el('p', '', 'Vos commandes validées et leur suivi apparaîtront ici dès leur enregistrement.'),
        el('p', 'service-note', 'Les demandes envoyées depuis le panier apparaîtront ici.'));
      ordersRoot.append(empty);
      return;
    }
    const list = el('div', 'orders-list');
    orders.forEach((order) => {
      const card = el('article', 'content-card order-card');
      const head = el('div', 'order-card-head');
      head.append(el('strong', '', 'Commande ' + order.ref),
        el('span', 'stock-pill', statusLabel(order.status)));
      const meta = el('p', 'service-note', 'Enregistrée le ' + dateText(order.createdAt) + ' · ' + price(order.totalAmount));
      const countdown = el('div', 'countdown-box');
      countdown.append(el('strong', '', order.countdown.label), el('span', '', order.countdown.detail));
      const detail = el('div', 'order-detail');
      detail.hidden = true;
      const button = el('button', 'btn-view-product', 'Voir le suivi détaillé');
      button.type = 'button';
      button.addEventListener('click', async () => {
        if (!detail.hidden) { detail.hidden = true; button.textContent = 'Voir le suivi détaillé'; return; }
        button.disabled = true;
        try {
          const result = await request('/api/orders/' + encodeURIComponent(order.ref));
          renderTracking(detail, result.order);
          detail.hidden = false;
          button.textContent = 'Masquer le suivi';
        } catch (error) { message(error.message, true); }
        finally { button.disabled = false; }
      });
      card.append(head, meta, countdown, button, detail);
      list.append(card);
    });
    ordersRoot.append(list);
  }
  function renderTracking(root, order) {
    root.replaceChildren();
    root.append(el('h3', '', 'Suivi de la commande ' + order.ref));
    if (order.status === 'annulee') root.append(el('p', '', 'Cette commande a été annulée.'));
    if (order.items?.length) {
      const items = el('ul', 'order-events');
      for (const item of order.items) items.append(el('li', '', (item.name || item.id) + ' × ' + item.qty +
        (Number.isSafeInteger(item.price) ? ' · ' + price(item.price) : '')));
      root.append(el('h4', '', 'Articles'), items);
    }
    const steps = el('ol', 'order-steps');
    order.steps.forEach((step) => {
      const li = el('li', 'order-step' + (step.done ? ' done' : ''));
      li.append(el('strong', '', step.label), el('span', '', step.description));
      steps.append(li);
    });
    root.append(steps);
    if (order.events.length) {
      root.append(el('h4', '', 'Historique'));
      const log = el('ul', 'order-events');
      order.events.forEach((event) => {
        log.append(el('li', '', dateText(event.createdAt) + ' — ' + statusLabel(event.status) +
          (event.note ? ' : ' + event.note : '')));
      });
      root.append(log);
    }
    root.append(el('p', 'service-note', 'Fuseau horaire affiché : Africa/Ouagadougou (GMT+0).'));
  }

  function renderReferral(data) {
    referralRoot.replaceChildren();
    referralRoot.append(el('h2', '', 'Mon parrainage'));
    const share = el('div', 'content-card referral-share');
    share.append(el('h3', '', 'Mon code de parrainage'),
      el('p', '', 'Partage ce code ou ce lien lors d’une inscription :'));
    const codeRow = el('div', 'code-box');
    const code = el('strong', '', data.code);
    const copy = el('button', 'btn-view-product', 'Copier mon code');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(data.code); message('Code copié : ' + data.code); }
      catch { message('Copie manuelle : ' + data.code); }
    });
    codeRow.append(code, copy);
    share.append(codeRow, el('p', 'service-note', 'Lien à partager : connexion.html?parrain=' + data.code));
    referralRoot.append(share);

    const progress = el('div', 'content-card');
    progress.append(el('h3', '', 'Atteindre le seuil'),
      el('p', '', data.qualifiedCount + ' fill(e)ul' + (data.qualifiedCount > 1 ? 's' : '') +
        ' inscrit' + (data.qualifiedCount > 1 ? 's' : '') + ' avec ton code sur ' + data.threshold + ' requis.'));
    const bar = el('div', 'progress-bar', undefined);
    const filled = Math.min(data.threshold, data.qualifiedCount);
    for (let i = 0; i < data.threshold; i++) {
      bar.append(el('span', 'progress-segment' + (i < filled ? ' filled' : '')));
    }
    progress.append(bar);
    progress.append(el('p', 'service-note', data.eligible
      ? 'Seuil atteint : tu participes au classement des meilleurs parrains.'
      : 'Continue à parrainer pour entrer dans le classement.'));
    if (data.myPrize) {
      progress.append(el('p', 'prize-banner', 'Lot remporté (place n°' + data.myPrize.rank + ') : ' + data.myPrize.label));
    }
    referralRoot.append(progress);

    const board = el('div', 'content-card');
    board.append(el('h3', '', 'Les 5 premiers parrains récompensés'),
      el('p', 'service-note', 'Les 5 premiers à atteindre le seuil reçoivent un lot, dans l’ordre d’arrivée.'));
    const list = el('ol', 'leaderboard');
    data.prizes.forEach((prize) => {
      const entry = data.board.find((b) => b.rank === prize.rank);
      const li = el('li', 'leaderboard-row');
      li.append(el('strong', '', 'Place n°' + prize.rank),
        el('span', '', entry ? (entry.isMe ? 'Vous' : 'Parrain qualifié') : 'Place à pourvoir'),
        el('span', 'leaderboard-prize', prize.label));
      list.append(li);
    });
    board.append(list);
    referralRoot.append(board);

    const invitees = el('div', 'content-card');
    invitees.append(el('h3', '', 'Mes filleuls'),
      el('p', '', data.inviteeCount ? data.inviteeCount + ' inscription(s) avec ton code.' : 'Aucun filleul inscrit pour le moment.'));
    referralRoot.append(invitees);
  }

  async function load() {
    message('Vérification du service des comptes…');
    try {
      const session = await request('/api/session');
      if (!session.profile) { setGuest(); return; }
      const result = await request('/api/account');
      renderProfile(result.profile);
      renderOrders(result.orders);
      renderReferral(result.referral);
      message(result.profile && !result.profile.neighborhood ? 'Ajoute ton quartier pour compléter ton profil.' : '');
    } catch (error) {
      setGuest();
      message(error.message, true);
    }
  }
  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!current) return;
    const button = profileForm.querySelector('button[type="submit"]');
    button.disabled = true;
    message('Enregistrement en cours…');
    try {
      const result = await request('/api/profile', 'PUT', Object.fromEntries(new FormData(profileForm)));
      renderProfile(result.profile);
      message('Profil enregistré.');
    } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  });
  profileForm.elements.phone.addEventListener('input', phoneChanged);
  profileForm.elements.email.addEventListener('input', phoneChanged);
  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await request('/api/logout', 'POST', {});
      if (window.ChinaDeal?.syncAuthHeader) window.ChinaDeal.syncAuthHeader(null);
      setGuest();
      message('Vous êtes déconnecté.');
    } catch (error) { message(error.message, true); }
    finally { logoutBtn.disabled = false; }
  });
  window.addEventListener('pageshow', (event) => { if (event.persisted) load(); });
  load();
})();
