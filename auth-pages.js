(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const page = document.body.dataset.page;
  const status = byId('authStatus');
  const login = byId('loginForm');
  const register = byId('registerForm');
  const googleBtn = byId('googleBtn');
  const googleNote = byId('googleNote');
  const params = new URLSearchParams(window.location.search);
  let available = false;

  function message(text, error = false) {
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('account-error', error);
    status.hidden = !text;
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

  if (page === 'inscription') {
    document.querySelectorAll('.profile-fields').forEach((target) => {
      target.append(byId('profileFieldsTemplate').content.cloneNode(true));
    });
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
    const ref = params.get('parrain');
    if (ref && register.elements.referralCode) {
      register.elements.referralCode.value = window.ChinaDealCommerce
        ? window.ChinaDealCommerce.normalizeCode(ref) : '';
    }
  }

  if (googleBtn) {
    const sponsor = params.get('parrain');
    googleBtn.addEventListener('click', () => {
      window.location.href = '/api/google/start' + (sponsor ? '?parrain=' + encodeURIComponent(sponsor) : '');
    });
    if (params.get('erreur') === 'google') {
      message('La connexion Google n’a pas pu aboutir. Réessaie ou utilise ton email et ton mot de passe.', true);
    }
  }

  async function load() {
    setAvailable(false);
    try {
      const config = await request('/api/google/config');
      if (config.enabled && googleBtn) {
        googleBtn.disabled = false;
        if (googleNote) googleNote.hidden = true;
      } else if (googleNote) {
        googleNote.hidden = false;
      }
      const session = await request('/api/session');
      setAvailable(true);
      if (session.profile) {
        message('Vous êtes déjà connecté en tant que ' + session.profile.firstName + '.');
        if (page === 'inscription') window.location.href = 'compte.html';
      }
    } catch (error) {
      message(error.message, true);
    }
  }
  load();
})();
