/* NLR store: tiny localStorage persistence layer with quota-error surfacing. */
(function () {
  'use strict';

  const PREFIX = 'nlr.';
  let errorHook = null;

  function get(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (e) {
      if (errorHook) {
        try { errorHook(key, e); } catch (_) { /* noop */ }
      }
      return false;
    }
  }

  function remove(key) {
    try { localStorage.removeItem(PREFIX + key); } catch (e) { /* noop */ }
  }

  function onError(fn) { errorHook = fn; }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
      Math.floor(Math.random() * 1e6).toString(36);
  }

  window.NLRStore = { get, set, remove, onError, uid };
})();
