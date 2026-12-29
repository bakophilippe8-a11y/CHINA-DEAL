(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const page = document.body.dataset.page;
  const stage = byId('authStage');
  const track = byId('authTrack');
  const login = byId('loginForm');
  const register = byId('registerForm');
  const googleBtns = [...document.querySelectorAll('.google-btn')];
  const googleNotes = [...document.querySelectorAll('.google-note')];
  const params = new URLSearchParams(window.location.search);
  const sponsor = params.get('parrain');
  let available = false;
  let view = stage.dataset.view || (page === 'inscription' ? 'register' : 'login');

  function clearMessages() {
    ['loginStatus', 'registerStatus'].forEach((id) => {
      const box = byId(id);
      if (box) { box.textContent = ''; box.hidden = true; box.classList.remove('account-error'); }
    });
  }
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
    [login, register].forEach((form) => {
      form.querySelector('button[type="submit"]').disabled = !value;
    });
  }
  function setView(next, animate = true) {
    const changed = view !== (next === 'register' ? 'register' : 'login');
    view = next === 'register' ? 'register' : 'login';
    if (changed) clearMessages();
    stage.dataset.view = view;
    document.title = (view === 'register' ? 'Créer un compte' : 'Connexion') + ' — CHINA DEAL';
    try { history.replaceState(null, '', view === 'register' ? 'inscription.html' : 'connexion.html'); } catch { /* ignore */ }
    const slides = [...track.querySelectorAll('.auth-slide')];
    slides.forEach((slide) => {
      const active = (view === 'login' && slide === slides[0]) || (view === 'register' && slide === slides[1]);
      slide.setAttribute('aria-hidden', String(!active));
      slide.inert = !active;
    });
    stage.scrollLeft = 0;
    stage.scrollTop = 0;
    if (!animate) track.classList.add('no-transition');
    else track.classList.remove('no-transition');
  }
  document.querySelectorAll('[data-switch]').forEach((control) => {
    control.addEventListener('click', (event) => {
      event.preventDefault();
      setView(control.dataset.switch, true);
      const first = (view === 'login' ? login : register).querySelector('input');
      setTimeout(() => first?.focus({ preventScroll: true }), 750);
    });
  });
  function bind(form, url, success) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!available) return;
      const side = form === login ? 'login' : 'register';
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      message('Enregistrement en cours…');
      try {
        const data = Object.fromEntries(new FormData(form));
        if (form === register) {
          // No manual code field in the UI: only a sponsor link can pre-fill the referral.
          const fromLink = sponsor && window.ChinaDealCommerce
            ? window.ChinaDealCommerce.normalizeCode(sponsor) : '';
          if (fromLink) data.referralCode = fromLink;
          else delete data.referralCode;
        }
        const result = await request(url, 'POST', data);
        if (window.ChinaDeal?.syncAuthHeader) window.ChinaDeal.syncAuthHeader(result.profile);
        message(success);
        setTimeout(() => { window.location.href = 'index.html?bienvenue=1'; }, 300);
      } catch (error) { message(error.message, true); }
      finally { button.disabled = !available; }
    });
  }
  bind(login, '/api/login', 'Connexion réussie.');
  bind(register, '/api/register', 'Compte créé.');

  const sponsorCode = sponsor && window.ChinaDealCommerce
    ? window.ChinaDealCommerce.normalizeCode(sponsor) : '';
  if (sponsorCode && view === 'login') setView('register', false);
  googleBtns.forEach((btn) => btn.addEventListener('click', () => {
    window.location.href = '/api/google/start' + (sponsor ? '?parrain=' + encodeURIComponent(sponsor) : '');
  }));
  if (params.get('erreur') === 'google') {
    message('La connexion Google n’a pas pu aboutir. Utilise ton email et ton mot de passe.', true);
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
      }
    } catch (error) { message(error.message, true); }
  }
  load();
})();
