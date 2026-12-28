(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChinaDealCommerce = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const REFERRAL_THRESHOLD = 5;
  const MAX_WINNERS = 5;
  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const ORDER_STEPS = [
    { status: 'confirmee', label: 'Commande confirmée', description: 'Votre commande est enregistrée.' },
    { status: 'fournisseur', label: 'Chez le fournisseur', description: 'Le fournisseur prépare votre sélection.' },
    { status: 'usine', label: 'Liste de l’usine', description: 'Les articles sont regroupés et contrôlés à l’usine.' },
    { status: 'en_transit', label: 'En route vers le Burkina Faso', description: 'Le colis est en transit international.' },
    { status: 'arrivee_burkina', label: 'Arrivée au Burkina Faso', description: 'Réception et préparation de la livraison.' },
    { status: 'livree', label: 'Livrée', description: 'Commande remise au client.' }
  ];
  const STEP_INDEX = Object.fromEntries(ORDER_STEPS.map((step, i) => [step.status, i]));
  const DEFAULT_PRIZES = [
    { rank: 1, label: 'Un ordinateur' },
    { rank: 2, label: 'Un téléphone' },
    { rank: 3, label: 'Un bon d’achat' },
    { rank: 4, label: 'Une somme d’argent' },
    { rank: 5, label: 'Une somme d’argent' }
  ];

  function normalizeCode(value) {
    if (typeof value !== 'string') return '';
    const clean = value.trim().toUpperCase().replace(/[\s-]/g, '');
    return /^[A-Z0-9]{6,12}$/.test(clean) ? clean : '';
  }

  function generateCode(bytes) {
    const source = bytes && bytes.length ? bytes : Array.from({ length: 8 }, () => Math.floor(Math.random() * 256));
    let code = '';
    for (const byte of source) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    return code.slice(0, 8);
  }

  function stepIndex(status) {
    return status === 'annulee' ? -1 : (STEP_INDEX[status] ?? 0);
  }

  function dayKey(ms) {
    // Ouagadougou is UTC+0 all year; UTC date is the local date.
    return new Date(ms).toISOString().slice(0, 10);
  }

  function countdown(targetMs, nowMs = Date.now()) {
    if (!Number.isSafeInteger(targetMs) || targetMs <= 0) {
      return { state: 'pending', label: 'Date à confirmer', detail: 'La date de réception sera précisée par l’équipe.', days: null, hours: null, minutes: null };
    }
    const diff = targetMs - nowMs;
    if (diff <= 0) {
      const today = dayKey(nowMs) === dayKey(targetMs);
      return { state: 'due', label: today ? 'Réception prévue aujourd’hui' : 'Date de réception dépassée',
        detail: 'L’équipe confirme le créneau de livraison.', days: 0, hours: 0, minutes: 0 };
    }
    const totalMinutes = Math.ceil(diff / 60000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    const hoursTotal = Math.ceil(diff / 3600000);
    const when = dayKey(targetMs) === dayKey(nowMs) ? 'Aujourd’hui'
      : dayKey(targetMs) === dayKey(nowMs + 86400000) ? 'Demain' : null;
    const label = days > 0 ? 'J-' + days + (hours ? ' · ' + hours + ' h' : '') : hours + ' h ' + minutes + ' min';
    const detail = (when ? when + ' : ' : 'Dans ') + hoursTotal + ' h avant réception au Burkina Faso';
    return { state: 'counting', label, detail, days, hours, minutes };
  }

  function rankSponsors(sponsors, threshold = REFERRAL_THRESHOLD) {
    const eligible = sponsors
      .filter((s) => Number(s.qualifiedCount) >= threshold)
      .sort((a, b) => (a.qualifiedAt || 0) - (b.qualifiedAt || 0) || a.id - b.id);
    return { eligible, winners: eligible.slice(0, MAX_WINNERS) };
  }

  return { REFERRAL_THRESHOLD, MAX_WINNERS, ORDER_STEPS, DEFAULT_PRIZES,
    normalizeCode, generateCode, stepIndex, countdown, rankSponsors };
});
