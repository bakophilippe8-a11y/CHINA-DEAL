(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const duo = byId('authDuo');
  const login = byId('loginForm');
  const register = byId('registerForm');
  const googleBtns = [...document.querySelectorAll('.google-btn')];
  const googleNotes = [...document.querySelectorAll('.google-note')];
  const params = new URLSearchParams(window.location.search);
  let available = false;

  function message(side, text, error = false) {
    const box = byId((side === 'register' ? 'register' : 'login') + 'Status');
    if (!box) return;
    box.textContent = text;
    box.classList.toggle('account-error', error);
    box.hidden = !text;
  }
  function setFocus(side) {
    duo.dataset.focus = side === 'register' ? 'register' : 'login';
  }
  // Both forms stay visible and usable; the links only animate the highlight and focus a field.
  document.querySelectorAll('[data-focus-side]').forEach((control) => {
    control.addEventListener('click', (event) => {
      event.preventDefault();
      const side = control.dataset.focusSide;
      setFocus(side);
      const first = document.querySelector('[data-side="' + side + '"] input');
      first?.focus();
    });
  });
  duo.querySelectorAll('[data-side]').forEach((col) => {
    col.addEventListener('focusin', () => setFocus(col.dataset.side));
  });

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
  function setAvailable(value) {
    available = value;
    [login, register].forEach((form) => {
      form.querySelector('button[type="submit"]').disabled = !value;
    });
  }
  function bind(form, side, url, success) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!available) return;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      setFocus(side);
      message(side, 'Enregistrement en cours…');
      try {
        const data = Object.fromEntries(new FormData(form));
        if (form === register && !data.referralCode) delete data.referralCode;
        const result = await request(url, 'POST', data);
        if (window.ChinaDeal?.syncAuthHeader) window.ChinaDeal.syncAuthHeader(result.profile);
        message(side, success);
        setTimeout(() => { window.location.href = 'index.html?bienvenue=1'; }, 300);
      } catch (error) { message(side, error.message, true); }
      finally { button.disabled = !available; }
    });
  }
  bind(login, 'login', '/api/login', 'Connexion réussie.');
  bind(register, 'register', '/api/register', 'Compte créé.');

  const buyer = byId('typeBuyer');
  const seller = byId('typeSeller');
  buyer.addEventListener('click', () => {
    buyer.classList.add('active'); buyer.setAttribute('aria-pressed', 'true');
    seller.classList.remove('active'); seller.setAttribute('aria-pressed', 'false');
    message('register', '');
  });
  seller.addEventListener('click', () => {
    message('register', 'L’espace commerçant sera ouvert prochainement. Créez un compte acheteur pour l’instant.', true);
  });

  const sponsor = params.get('parrain');
  if (sponsor && register.elements.referralCode) {
    register.elements.referralCode.value = window.ChinaDealCommerce
      ? window.ChinaDealCommerce.normalizeCode(sponsor) : '';
  }
  googleBtns.forEach((btn) => btn.addEventListener('click', () => {
    window.location.href = '/api/google/start' + (sponsor ? '?parrain=' + encodeURIComponent(sponsor) : '');
  }));
  if (params.get('erreur') === 'google') {
    message('login', 'La connexion Google n’a pas pu aboutir. Utilise ton email et ton mot de passe.', true);
  }

  setFocus(duo.dataset.focus);
  async function load() {
    setAvailable(false);
    try {
      const config = await request('/api/google/config');
      if (config.enabled) {
        googleBtns.forEach((b) => { b.disabled = false; });
        googleNotes.forEach((n) => { n.hidden = true; });
      } else {
        googleNotes.forEach((n) => { n.hidden = false; });
      }
      const session = await request('/api/session');
      setAvailable(true);
      if (session.profile) {
        message('login', 'Vous êtes déjà connecté en tant que ' + session.profile.firstName + '.');
      }
    } catch (error) { message('login', error.message, true); }
  }
  load();
})();
