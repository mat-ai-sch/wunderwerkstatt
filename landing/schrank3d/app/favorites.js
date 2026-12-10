import { catalog as products } from './catalog.js?v=produkttexte-20261123-v4';
import { guestFavorites, setGuestFavorite, refreshGuestAccess, clearClonedGuest, accountFavorites, GUEST_ACCESS_KEY, GUEST_DATA_KEY } from './favorite-storage.js?v=20261123-v2';

const storageKey = 'wunderwerkstatt.favorites.v1';
const authStorageKey = 'wunderwerkstatt-kontotest';
const sharedOrigin = 'https://wunderwerkstatt.nrw';
const productById = new Map(products.map(product => [product.id, product]));
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const productLabel = product => product.dimensions ? `${product.name}, ${product.dimensions}` : product.name;
const validIds = values => new Set((Array.isArray(values) ? values : []).filter(id => productById.has(id)));
const parseIds = value => { try { return validIds(JSON.parse(value || '[]')); } catch { return new Set(); } };
const readLocal = () => { try { return parseIds(localStorage.getItem(storageKey)); } catch { return new Set(); } };
const storedAuth = () => { try { return Boolean(localStorage.getItem(authStorageKey)); } catch { return false; } };

let ids = readLocal(), mode = 'local', account = null, guestSessionId = null;
let storageWritable = true, generation = 0, clientPromise = null;
const pending = new Set();
export const starSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2L12 17.3l-5.7 2.9 1.1-6.2L2.9 9.6l6.3-.9L12 3Z"/></svg>';
export const getFavorites = () => products.filter(product => ids.has(product.id));

function updateButtons() {
  document.querySelectorAll('[data-favorite]').forEach(button => {
    const product = productById.get(button.dataset.favorite);
    if (!product) return;
    const active = ids.has(product.id);
    button.disabled = mode === 'loading' || pending.has(product.id);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', `${productLabel(product)} ${active ? 'aus Favoriten entfernen' : 'merken'}`);
    const label = button.querySelector('span');
    if (label) label.textContent = active ? 'Gemerkt' : 'Merken';
  });
}

export function favoriteButton(product, withText = false) {
  const active = ids.has(product.id);
  return `<button type="button" class="favorite-toggle${withText ? ' with-label' : ''}" data-favorite="${esc(product.id)}" data-with-label="${withText}" aria-pressed="${active}" aria-label="${esc(productLabel(product))} ${active ? 'aus Favoriten entfernen' : 'merken'}"${mode === 'loading' || pending.has(product.id) ? ' disabled' : ''}>${starSVG}${withText ? `<span>${active ? 'Gemerkt' : 'Merken'}</span>` : ''}</button>`;
}

function script(src, integrity) {
  return new Promise((resolve,reject) => {
    const tag = document.createElement('script');
    tag.src = src;
    if (integrity) { tag.integrity = integrity; tag.crossOrigin = 'anonymous'; }
    tag.onload = resolve; tag.onerror = reject;
    document.head.append(tag);
  });
}

async function accountClient() {
  if (!clientPromise) clientPromise = (async () => {
    if (!window.WW_AUTH_CONFIG) await script('/auth-config.js');
    if (!window.supabase?.createClient) await script('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.105.0/dist/umd/supabase.js', 'sha384-OMZvx3Vy2g+m2/bV7wq4vKCSjS3P2+OVcOXSaqWaoK3ZoSAHaje1LSM9FK4MNk2J');
    const config = window.WW_AUTH_CONFIG;
    if (!config?.supabaseUrl || !config?.supabasePublishableKey || !window.supabase?.createClient) throw new Error('account-unavailable');
    const client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {auth:{flowType:'pkce',storageKey:authStorageKey,experimental:{passkey:true}}});
    // Supabase recommends scheduling async work outside its auth callback.
    client.auth.onAuthStateChange(() => { setTimeout(() => { void refreshMode(); },0); });
    return client;
  })().catch(error => { clientPromise = null; throw error; });
  return clientPromise;
}

async function refreshMode() {
  const request = ++generation;
  if (location.origin !== sharedOrigin) { mode='local'; ids=readLocal(); updateButtons(); return; }
  try {
    clearClonedGuest(window);
    const guest = guestFavorites(sessionStorage);
    if (guest) {
      account=null; guestSessionId=guest.sessionId; mode='guest'; ids=validIds(guest.ids); updateButtons(); return;
    }
    if (!storedAuth()) { account=null; guestSessionId=null; mode='local'; ids=readLocal(); updateButtons(); return; }
    mode='loading'; ids=new Set(); updateButtons();
    const client = await accountClient();
    const {data:sessionData,error:sessionError} = await client.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      if (request===generation) { account=null; mode='local'; ids=readLocal(); updateButtons(); }
      return;
    }
    const {data:userData,error:userError} = await client.auth.getUser();
    if (userError || !userData.user?.id || userData.user.id !== sessionData.session.user?.id) throw userError || new Error('account-unavailable');
    const store = accountFavorites(client,userData.user.id);
    const values = await store.list();
    if (request!==generation) return;
    account=store; guestSessionId=null; mode='account'; ids=validIds(values); updateButtons();
  } catch {
    if (request!==generation) return;
    account=null; guestSessionId=null; mode='unavailable'; ids=new Set(); updateButtons();
  }
}

export function wireFavorites(root, onChange) {
  root.querySelectorAll('[data-favorite]').forEach(button => button.onclick = async () => {
    const id = button.dataset.favorite, product = productById.get(id);
    if (!product || pending.has(id) || mode === 'loading') return;
    const startGeneration = generation, startMode = mode;
    if (startMode === 'unavailable') { onChange?.({active:false,p:product,persisted:false,error:true,mode:startMode}); return; }
    if (startMode === 'local' && storageWritable) {
      try { ids=parseIds(localStorage.getItem(storageKey)); } catch { storageWritable=false; }
    }
    if (startMode === 'guest') {
      try {
        const current = guestFavorites(sessionStorage);
        if (!current || current.sessionId !== guestSessionId) throw new Error('guest-expired');
        ids=validIds(current.ids);
      } catch { ids=new Set(); mode='unavailable'; updateButtons(); onChange?.({active:false,p:product,persisted:false,error:true,mode:startMode}); return; }
    }
    const wasActive = ids.has(id), active = !wasActive;
    pending.add(id); updateButtons();
    try {
      if (startMode === 'account') await account.set(id,active);
      else if (startMode === 'guest') {
        await refreshGuestAccess(sessionStorage,guestSessionId);
        if (startGeneration!==generation) return;
        ids=validIds(setGuestFavorite(sessionStorage,id,active,guestSessionId));
      }
      else {
        active ? ids.add(id) : ids.delete(id);
        try { localStorage.setItem(storageKey,JSON.stringify([...ids])); storageWritable=true; }
        catch { storageWritable=false; }
      }
      if (startGeneration!==generation) return;
      if (startMode === 'account') active ? ids.add(id) : ids.delete(id);
      onChange?.({active,p:product,persisted:startMode !== 'local' || storageWritable,mode:startMode});
    } catch {
      if (startGeneration===generation) onChange?.({active:wasActive,p:product,persisted:false,error:true,mode:startMode});
    } finally { pending.delete(id); updateButtons(); }
  });
}

window.addEventListener('storage', event => {
  if (event.key === authStorageKey) { void refreshMode(); return; }
  if (mode === 'local' && (event.key === storageKey || event.key === null)) { ids=parseIds(event.key === null ? null : event.newValue); updateButtons(); }
  if (event.storageArea === sessionStorage && (event.key === GUEST_ACCESS_KEY || event.key === GUEST_DATA_KEY)) void refreshMode();
});
window.addEventListener('pageshow', () => { if (location.origin===sharedOrigin) void refreshMode(); });
void refreshMode();
