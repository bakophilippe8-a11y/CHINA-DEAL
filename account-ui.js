(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const status = byId('accountStatus');
  const guest = byId('accountGuest');
  const member = byId('accountMember');
  const login = byId('loginForm');
  const register = byId('registerForm');
  const profileForm = byId('profileForm');
  const retry = byId('accountRetry');
  const DISPLAY_KEY = 'china_deal_account_name';
  let current = null;
  let available = false;
  const fields = ['lastName', 'firstName', 'phone', 'city', 'neighborhood', 'address'];
  document.querySelectorAll('.profile-fields').forEach((target) => {
    target.append(byId('profileFieldsTemplate').content.cloneNode(true));
  });
  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle('account-error', error);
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
    [login, register, profileForm].forEach((form) => {
      form.querySelector('button[type="submit"]').disabled = !value;
    });
  }
  function tab(isRegister) {
    login.hidden = isRegister;
    register.hidden = !isRegister;
    byId('showLogin').setAttribute('aria-pressed', String(!isRegister));
    byId('showRegister').setAttribute('aria-pressed', String(isRegister));
    byId('accountChoiceHint').textContent = isRegister
      ? 'Pas encore de compte ? Renseignez vos informations pour vous inscrire.'
      : 'Déjà inscrit ? Connectez-vous avec votre téléphone et votre mot de passe.';
    if (available) message('');
  }
  function phoneChanged() {
    const changed = Boolean(current && profileForm.elements.phone.value.trim() !== current.phone);
    byId('currentPasswordField').hidden = !changed;
    profileForm.elements.password.required = changed;
    if (!changed) profileForm.elements.password.value = '';
  }
  function syncHeader(profile) {
    const label = byId('authHeaderLabel');
    const name = profile ? (profile.firstName || '') : '';
    if (label) label.textContent = profile
      ? (name ? 'Mon compte · ' + name : 'Mon compte')
      : 'Connexion ou inscription';
    try {
      if (name) sessionStorage.setItem(DISPLAY_KEY, name);
      else sessionStorage.removeItem(DISPLAY_KEY);
    } catch { /* sessionStorage may be blocked. */ }
  }
  function render(profile) {
    current = profile;
    syncHeader(profile);
    guest.hidden = Boolean(profile);
    member.hidden = !profile;
    retry.hidden = true;
    if (profile) {
      fields.forEach((key) => { profileForm.elements[key].value = profile[key] || ''; });
      profileForm.elements.password.value = '';
      phoneChanged();
    } else {
      login.reset();
      register.reset();
      tab(false);
    }
  }
  async function load() {
    retry.hidden = true;
    setAvailable(false);
    guest.hidden = false;
    member.hidden = true;
    message('Vérification du service des comptes…');
    try {
      const result = await request('/api/session');
      setAvailable(true);
      if (result.profile) render(result.profile);
      message(result.profile && !result.profile.neighborhood ? 'Ajoute ton quartier pour compléter ton profil.' : '');
    } catch (error) {
      syncHeader(null);
      message(error.message, true);
      retry.hidden = false;
    }
  }
  function bind(form, url, method, success, redirectHome = false) {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!available) return;
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      message('Enregistrement en cours…');
      try {
        const data = Object.fromEntries(new FormData(form));
        if (form === register && !data.referralCode) delete data.referralCode;
        const result = await request(url, method, data);
        render(result.profile);
        message(result.profile && !result.profile.neighborhood ? 'Ajoute ton quartier pour compléter ton profil.' : success);
        if (redirectHome) setTimeout(() => { window.location.href = 'index.html?bienvenue=1'; }, 350);
      } catch (error) { message(error.message, true); }
      finally { button.disabled = !available; }
    });
  }
  byId('showLogin').addEventListener('click', () => tab(false));
  byId('showRegister').addEventListener('click', () => tab(true));
  profileForm.elements.phone.addEventListener('input', phoneChanged);
  bind(login, '/api/login', 'POST', 'Connexion réussie.', true);
  bind(register, '/api/register', 'POST', 'Compte créé.', true);
  bind(profileForm, '/api/profile', 'PUT', 'Profil enregistré.');
  byId('logoutBtn').addEventListener('click', async () => {
    const button = byId('logoutBtn');
    button.disabled = true;
    try {
      await request('/api/logout', 'POST', {});
      render(null);
      message('Vous êtes déconnecté.');
    } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  });
  const sponsor = new URLSearchParams(window.location.search).get('parrain');
  if (sponsor && register.elements.referralCode) {
    register.elements.referralCode.value = window.ChinaDealCommerce
      ? window.ChinaDealCommerce.normalizeCode(sponsor) : '';
  }
  retry.addEventListener('click', load);
  window.addEventListener('pageshow', (event) => { if (event.persisted) load(); });
  load();
})();
