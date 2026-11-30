// Batch — Firebase Realtime Database store (shared bon-echo project). Per-record writes only.
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import { getDatabase, ref, onValue, push, update, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js';
import { makeApi } from './storeapi.mjs';

const FB_CONFIG = {
  apiKey: 'AIzaSyD9AJbPC9M4gpTyvfIoRcqILq0ZOom1OBs',
  authDomain: 'bon-echo-bd946.firebaseapp.com',
  databaseURL: 'https://bon-echo-bd946-default-rtdb.firebaseio.com',
  projectId: 'bon-echo-bd946',
  storageBucket: 'bon-echo-bd946.firebasestorage.app',
  messagingSenderId: '196437731482',
  appId: '1:196437731482:web:3ac836962ce7d89e735723',
};
const CACHE_KEY = 'batch_cache';

export async function connect({ path = 'batch/main', onState, onStatus } = {}) {
  const C = globalThis.BatchCore;
  if (!/^batch\/(main|zz-test-[a-z0-9-]+)$/.test(path)) throw new Error('bad data path: ' + path);
  const cacheKey = path === 'batch/main' ? CACHE_KEY : CACHE_KEY + ':' + path;

  // Show last-known data straight away (offline open); writes stay blocked until the first live snapshot.
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached && onState) onState(C.normalizeState(JSON.parse(cached)));
  } catch (e) { /* storage blocked or corrupt — start empty */ }

  const app = getApps().find((a) => a.name === 'batch') || initializeApp(FB_CONFIG, 'batch');
  const db = getDatabase(app);
  const root = ref(db, path);
  let ready = false;

  if (onStatus) onStatus('connecting');
  onValue(ref(db, '.info/connected'), (snap) => {
    if (onStatus) onStatus(snap.val() === true ? 'live' : 'offline');
  });
  onValue(root, (snap) => {
    const state = C.normalizeState(snap.val());
    ready = true;
    try { localStorage.setItem(cacheKey, JSON.stringify(state)); } catch (e) { /* quota / private mode */ }
    if (onState) onState(state);
  });

  const prim = {
    ts: () => serverTimestamp(),
    // Resolve with the new key at once: the local snapshot already has it, and offline the server ack may be far away.
    push: (p, value) => {
      const r = push(ref(db, path + '/' + p));
      update(root, { [p + '/' + r.key]: value }).catch((e) => console.error('Batch write failed', e));
      return r.key;
    },
    update: (map) => { update(root, map).catch((e) => console.error('Batch write failed', e)); },
  };
  const store = makeApi(prim, () => ready);
  Object.defineProperty(store, 'ready', { get: () => ready, enumerable: true });
  return store;
}
