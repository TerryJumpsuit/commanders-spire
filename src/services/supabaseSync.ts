import { createClient } from '@supabase/supabase-js';
import { db, type UserAccount } from '../db/ledgerDb';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/i, '').replace(/\/$/, '');
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const proxyFetch: typeof fetch = (input, init) => {
  const targetUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  headers.set('x-target-url', targetUrl);
  return fetch('/api/supabase-proxy', { ...init, headers });
};
export const supabase = rawUrl && anon ? createClient(rawUrl, anon, { global: { fetch: proxyFetch } }) : null;


const toAuthEmail = (userOrEmail: string) =>
  userOrEmail.includes('@') ? userOrEmail.trim().toLowerCase() : `${userOrEmail.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')}@commandersspire.app`;

export async function cloudAuth(mode: 'login' | 'register', rawUser: string, password: string): Promise<{ username?: string; error?: string }> {
  if (!supabase) return { error: 'Cloud sync not configured.' };
  const email = toAuthEmail(rawUser);
  const cleanUser = rawUser.split('@')[0].trim().toLowerCase();
  if (mode === 'register') {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error || !data.user) return { error: error?.message || 'Registration failed.' };
    const isAdmin = cleanUser === 'thomas' || cleanUser === 'admin' || cleanUser.startsWith('tester');
    await supabase.from('profiles').upsert({ id: data.user.id, username: cleanUser, display_name: rawUser.split('@')[0].trim(), is_admin: isAdmin, is_patron: isAdmin, created_at: Date.now() });
    return { username: cleanUser };
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: error?.message || 'Invalid login.' };
  const { data: prof } = await supabase.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  return { username: prof?.username || cleanUser };
}
export async function pullCloudVault(username: string): Promise<void> {
  if (!supabase) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data: prof } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (prof) {
    const acc: UserAccount = { username: prof.username, displayName: prof.display_name || prof.username, passwordHash: 'cloud', avatarUrl: prof.avatar_url || undefined, bio: prof.bio || undefined, following: prof.following || [], isAdmin: prof.is_admin, isPatron: prof.is_patron, createdAt: prof.created_at };
    await db.users.put(acc);
  }
  const { data: vault } = await supabase.from('user_vaults').select('*').eq('username', username).maybeSingle();
  if (vault) {
    await db.decks.where('ownerUsername').equals(username).delete();
    await db.inventory.where('ownerUsername').equals(username).delete();
    await db.studyBookmarks.where('ownerUsername').equals(username).delete();
    if (Array.isArray(vault.decks) && vault.decks.length) await db.decks.bulkAdd(vault.decks.map((d: any) => ({ ...d, id: undefined, ownerUsername: username })));
    if (Array.isArray(vault.inventory) && vault.inventory.length) await db.inventory.bulkAdd(vault.inventory.map((c: any) => ({ ...c, id: undefined, ownerUsername: username })));
    if (Array.isArray(vault.bookmarks) && vault.bookmarks.length) await db.studyBookmarks.bulkAdd(vault.bookmarks.map((b: any) => ({ ...b, id: undefined, ownerUsername: username })));
  }
  const { data: pub } = await supabase.from('public_decks').select('*').neq('owner_username', username);
  if (Array.isArray(pub)) {
    for (const row of pub) {
      await db.decks.where({ ownerUsername: row.owner_username, name: row.deck.name }).delete();
      await db.decks.add({ ...row.deck, id: undefined });
      await db.inventory.where({ ownerUsername: row.owner_username, assignedDeck: row.deck.name }).delete();
      if (Array.isArray(row.cards) && row.cards.length) await db.inventory.bulkAdd(row.cards.map((c: any) => ({ ...c, id: undefined })));
    }
  }
}

export async function pushCloudVault(username: string): Promise<void> {
  if (!supabase) return;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const [prof, decks, inventory, bookmarks] = await Promise.all([
    db.users.get(username), db.decks.where('ownerUsername').equals(username).toArray(),
    db.inventory.where('ownerUsername').equals(username).toArray(), db.studyBookmarks.where('ownerUsername').equals(username).toArray()
  ]);
  if (prof) await supabase.from('profiles').upsert({ id: user.id, username, display_name: prof.displayName || username, avatar_url: prof.avatarUrl || null, bio: prof.bio || null, following: prof.following || [], is_admin: Boolean(prof.isAdmin), is_patron: Boolean(prof.isPatron), created_at: prof.createdAt });
  await supabase.from('user_vaults').upsert({ username, decks, inventory, bookmarks, updated_at: Date.now() });
  await supabase.from('public_decks').delete().eq('owner_username', username);
  for (const d of decks.filter((x) => !x.isSandbox && x.isPublic !== false)) {
    const cards = inventory.filter((c) => c.assignedDeck === d.name);
    await supabase.from('public_decks').upsert({ deck_key: `${username}::${d.name}`, owner_username: username, deck: d, cards, updated_at: Date.now() });
  }
}
