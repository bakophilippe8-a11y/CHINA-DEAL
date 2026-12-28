(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const page = document.body.dataset.page;
  const track = byId('authTrack');
  const login = byId('loginForm');
  const register = byId('registerForm');
  const googleBtns = [...document.querySelectorAll('.google-btn')];
  const googleNotes = [...document.querySelectorAll('.google-note')];
  const params = new URLSearchParams(window.location.search);
  let available = false;
  let view = track.dataset.view || (page === 'inscription' ? 'register' : 'login');

  function message(text, error = false) {
    const box = byId(view === 'login' ? 'loginStatus' : 'registerStatus');
    if (!box) return;
    box.textContent = text;
    box.classList.toggle('account-error', error);
    box.hidden = !text;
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
  function setAvailable(value) {
    available = value;
    [login, register].filter(Boolean).forEach((form) => {
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = !value;
    });
  }
  function setView(next, animate = true) {
    view = next === 'register' ? 'register' : 'login';
    track.dataset.view = view;
    document.title = (view === 'register' ? 'Créer un compte' : 'Connexion') + ' — CHINA DEAL';
    try { history.replaceState(null, '', view === 'register' ? 'inscription.html' : 'connexion.html'); } catch { /* ignore */ }
    const slides = [...track.querySelectorAll('.auth-slide')];
    slides.forEach((slide) => {
      // 1st slide visible in login view, 2nd slide visible in register view.
      const active = (view === 'login' && slide === slides[0]) || (view === 'register' && slide === slides[1]);
      slide.setAttribute('aria-hidden', String(!active));
      slide.inert = !active;
    });
    if (!animate) track.classList.add('no-transition');
    else track.classList.remove('no-transition');
  }
  document.querySelectorAll('[data-switch]').forEach((control) => {
    control.addEventListener('click', (event) => {
      event.preventDefault();
      setView(control.dataset.switch, true);
      const first = document.querySelector('[data-view="' + view + '"] input');
      setTimeout(() => first?.focus(), 320);
    });
  });
  function bind(form, url, success, redirectHome = false) {
    if (!form) return;
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!available) return;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      message('Enregistrement en cours…');
      try {
        const data = Object.fromEntries(new FormData(form));
        if (form === register && !data.referralCode) delete data.referralCode;
        const result = await request(url, 'POST', data);
        if (window.ChinaDeal?.syncAuthHeader) window.ChinaDeal.syncAuthHeader(result.profile);
        message(success);
        if (redirectHome) setTimeout(() => { window.location.href = 'index.html?bienvenue=1'; }, 300);
      } catch (error) { message(error.message, true); }
      finally { button.disabled = !available; }
    });
  }
  bind(login, '/api/login', 'Connexion réussie.', true);
  bind(register, '/api/register', 'Compte créé.', true);

  const buyer = byId('typeBuyer');
  const seller = byId('typeSeller');
  buyer.addEventListener('click', () => {
    buyer.classList.add('active'); buyer.setAttribute('aria-pressed', 'true');
    seller.classList.remove('active'); seller.setAttribute('aria-pressed', 'false');
    message('');
  });
  seller.addEventListener('click', () => {
    message('L’espace commerçant sera ouvert prochainement. Pour l’instant, créez un compte acheteur.', true);
  });

  const sponsor = params.get('parrain');
  if (sponsor && register.elements.referralCode) {
    register.elements.referralCode.value = window.ChinaDealCommerce
      ? window.ChinaDealCommerce.normalizeCode(sponsor) : '';
    const guessed = window.ChinaDealCommerce ? window.ChinaDealCommerce.normalizeCode(sponsor) : '';
    if (guessed && view === 'login') setView('register', false);
  }
  googleBtns.forEach((btn) => btn.addEventListener('click', () => {
    window.location.href = '/api/google/start' + (sponsor ? '?parrain=' + encodeURIComponent(sponsor) : '');
  }));
  if (params.get('erreur') === 'google') {
    message('La connexion Google n’a pas pu aboutir. Réessaie ou utilise ton email et ton mot de passe.', true);
  }

  setView(view, false);
  requestAnimationFrame(() => track.classList.remove('no-transition'));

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
        message('Vous êtes déjà connecté en tant que ' + session.profile.firstName + '.');
        if (view === 'register') setView('login', true);
      }
    } catch (error) { message(error.message, true); }
  }
  load();
})();
