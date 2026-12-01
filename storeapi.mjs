// Batch — the one write API both stores expose. `prim` supplies push/update/ts for the backend.
export function makeApi(prim, isReady) {
  const C = globalThis.BatchCore;
  const guard = (fn) => (...a) => (isReady() ? Promise.resolve().then(() => fn(...a)) : Promise.reject(new Error('not ready')));
  const patchMap = (base, patch) => {
    const m = {};
    Object.keys(patch || {}).forEach((k) => { m[base + '/' + k] = patch[k] === undefined ? null : patch[k]; });
    return m;
  };
  return {
    addRecipe: guard((r) => prim.push('recipes', Object.assign({}, r, { createdAt: prim.ts(), updatedAt: prim.ts() }))),
    updateRecipe: guard((id, patch) => prim.update(Object.assign(patchMap('recipes/' + id, patch), { ['recipes/' + id + '/updatedAt']: prim.ts() }))),
    removeRecipe: guard((id) => prim.update({ ['recipes/' + id]: null, ['cooks/' + id]: null, ['week/picks/' + id]: null })),
    addCook: guard((rid, cook) => prim.push('cooks/' + rid, Object.assign({}, cook, { createdAt: prim.ts() }))),
    updateCook: guard((rid, cid, patch) => prim.update(patchMap('cooks/' + rid + '/' + cid, patch))),
    setRating: guard((rid, cid, person, r) => prim.update({
      ['cooks/' + rid + '/' + cid + '/ratings/' + person]: r ? { score: C.clampScore(r.score), comment: String(r.comment || '') } : null,
    })),
    removeCook: guard((rid, cid) => prim.update({ ['cooks/' + rid + '/' + cid]: null })),
    // Per field: one person changing portions while the other toggles split never loses either change.
    setPick: guard((rid, p) => {
      p = p || {};
      const m = {};
      if ('portions' in p) m['week/picks/' + rid + '/portions'] = Math.max(1, Math.round(Number(p.portions) || 1));
      if ('split' in p) m['week/picks/' + rid + '/split'] = !!p.split;
      return prim.update(m);
    }),
    removePick: guard((rid) => prim.update({ ['week/picks/' + rid]: null })),
    newWeek: guard(() => prim.update({ 'week/picks': null, 'shop/checked': null })),
    addManual: guard((name) => prim.push('shop/manual', { name: String(name || '').trim(), done: false, at: prim.ts() })),
    setManual: guard((id, p) => prim.update({ ['shop/manual/' + id + '/done']: !!(p && p.done) })),
    removeManual: guard((id) => prim.update({ ['shop/manual/' + id]: null })),
    setChecked: guard((key, on) => prim.update({ ['shop/checked/' + key]: on ? true : null })),
  };
}
