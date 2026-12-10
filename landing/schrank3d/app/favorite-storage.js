// The two stores are deliberately isolated. No account token is passed between origins.
export const GUEST_ACCESS_KEY = 'ww.gast.zugang';
export const GUEST_DATA_KEY = 'ww.gast.auswahl';
export const GUEST_IDLE_MS = 30 * 60 * 1000;

// window.open may clone sessionStorage. Clear only the new tab's guest state;
// detaching the opener also preserves a subsequently verified guest on navigation.
export function clearClonedGuest(host) {
  if (!host.opener) return false;
  const keys = [GUEST_ACCESS_KEY, 'ww.gast.anforderung', GUEST_DATA_KEY, 'ww-gast.sitzung.v1'];
  if (!keys.some(key => host.sessionStorage.getItem(key) !== null)) return false;
  for (const key of keys) host.sessionStorage.removeItem(key);
  try { host.opener = null; } catch { /* No guest state was retained in this tab. */ }
  return true;
}

export function guestAccess(storage, now = Date.now()) {
  try {
    const access = JSON.parse(storage.getItem(GUEST_ACCESS_KEY) || 'null');
    if (!access || typeof access.token !== 'string' || !access.token ||
        !Number.isFinite(access.expires) || access.expires <= now) return null;
    return { sessionId: access.token.slice(0, 20), expires: access.expires };
  } catch { return null; }
}

function guestState(storage, access, now) {
  let state;
  try { state = JSON.parse(storage.getItem(GUEST_DATA_KEY) || 'null'); } catch { state = null; }
  if (!state) return { lists: [{name:'Meine Merkliste',ids:[]}], active:0, cart:{}, contact:{}, updated:now, sessionId:access.sessionId };
  if (state.sessionId !== access.sessionId || !Number.isFinite(state.updated) ||
      state.updated + GUEST_IDLE_MS <= now || !Array.isArray(state.lists) || !state.lists.length ||
      !state.cart || !state.contact) throw new Error('guest-expired');
  if (!state.lists.every(list => list && Array.isArray(list.ids))) throw new Error('guest-invalid');
  if (!Number.isInteger(state.active) || !state.lists[state.active]) state.active = 0;
  return state;
}

export function guestFavorites(storage, now = Date.now()) {
  const access = guestAccess(storage, now);
  if (!access) return null;
  const state = guestState(storage, access, now);
  return { ids:[...new Set(state.lists[state.active].ids.filter(id => typeof id === 'string'))], sessionId:access.sessionId };
}

export function setGuestFavorite(storage, id, active, expectedSessionId, now = Date.now()) {
  const access = guestAccess(storage, now);
  if (!access || access.sessionId !== expectedSessionId) throw new Error('guest-expired');
  const state = guestState(storage, access, now);
  const list = state.lists[state.active];
  const ids = new Set(list.ids);
  active ? ids.add(id) : ids.delete(id);
  list.ids = [...ids];
  state.updated = now;
  storage.setItem(GUEST_DATA_KEY, JSON.stringify(state));
  return list.ids;
}

// Reuse the same server session check as the guest profile; the token stays in the request body.
export async function refreshGuestAccess(storage, expectedSessionId, fetcher = fetch) {
  let access;
  try { access = JSON.parse(storage.getItem(GUEST_ACCESS_KEY) || 'null'); } catch { access = null; }
  if (!access || typeof access.token !== 'string' || access.token.slice(0,20) !== expectedSessionId ||
      typeof access.email !== 'string' || !Number.isFinite(access.expires) || access.expires <= Date.now()) throw new Error('guest-expired');
  const response = await fetcher('https://lvereygccmzxdkdagwmu.supabase.co/functions/v1/gastzugang', {
    method:'POST', headers:{'Content-Type':'application/json'}, credentials:'omit', cache:'no-store',
    referrerPolicy:'no-referrer', signal:AbortSignal.timeout(18000),
    body:JSON.stringify({action:'session',email:access.email,token:access.token})
  });
  if (!response.ok) throw new Error('guest-unavailable');
  const result = await response.json();
  const latest = JSON.parse(storage.getItem(GUEST_ACCESS_KEY) || 'null');
  if (!latest || latest.token !== access.token || !Number.isFinite(result.expires) || result.expires <= Date.now()) throw new Error('guest-expired');
  storage.setItem(GUEST_ACCESS_KEY,JSON.stringify({...latest,expires:result.expires}));
}

export function accountFavorites(client, userId) {
  return {
    async list() {
      const {data,error} = await client.from('customer_favorites').select('product_id').eq('user_id', userId);
      if (error) throw error;
      return (data || []).map(row => row.product_id);
    },
    async set(id, active) {
      const table = client.from('customer_favorites');
      const result = active
        ? await table.upsert({user_id:userId,product_id:id},{onConflict:'user_id,product_id'})
        : await table.delete().eq('user_id',userId).eq('product_id',id);
      if (result.error) throw result.error;
    }
  };
}
