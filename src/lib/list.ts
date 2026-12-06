// The suite's shared shopping list, in the Supabase `shopping_items` table.
//
//   fetchList()                      → every item on my suite's list (hidden ones left out)
//   addListItem(item)                → saves a new item, hands back the server's `created_at`
//   setItemDone(id, done, doneAt)    → checks it off / un-checks it
//   setItemHidden(id, hidden)        → swipe-delete (hide) / Undo (un-hide)
//   readCachedList / writeCachedList → the copy kept on this device, so the list draws instantly
//   newItemId()                      → a fresh id, made on the phone (see below)
//   sortList(items)                  → the order the screen shows them in
//
// Why ids are made on the phone: the item goes on screen BEFORE it's saved ("optimistic").
// If the database picked the id, the row would change id when the save came back, and its
// animations would start over. Making it here means it has its final id from the start.
//
// Why delete = hide: Undo must put an item back exactly as it was (same id, same "added by").
// The database only lets you add items as yourself, so a real delete couldn't be undone that
// way. Hidden items get a `deleted_at` time and simply aren't fetched
// (supabase/migrations/0003_hide_list_items.sql).
//
// No "which suite" filter anywhere: the database's security rules only ever show me my own
// suite's items. Like status.ts, everything returns a plain result, never a raw error.

import type { PostgrestError } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';

import { supabase } from './supabase';
import { readCache, writeCache } from './deviceCache';

export type ListItem = {
  id: string;
  name: string;
  addedBy: string | null; // their account id (null = that account was deleted)
  done: boolean; // false = "Need", true = "Got it"
  doneAt: string | null; // when it was checked off (sorts "Got it", newest first)
  createdAt: string; // when it was added (sorts "Need", newest first)
};

// 'gone' = the item isn't in the database any more (e.g. the suite was deleted).
// 'full' = the suite's list already holds 500 items (0005_security_batch_1.sql).
export type ListProblem = 'signedOut' | 'offline' | 'gone' | 'full' | 'unknown';

export type ListFetchResult = { ok: true; items: ListItem[] } | { ok: false; reason: ListProblem };
export type ListSaveResult = { ok: true } | { ok: false; reason: ListProblem };
export type ListAddResult = { ok: true; createdAt: string } | { ok: false; reason: ListProblem };

export const newItemId = () => Crypto.randomUUID();

// ─── Order on screen ─────────────────────────────────────────────────────────
// Need first (newest added on top), then Got it (newest checked off on top).
// Every change re-sorts, so the screen always matches what a fresh fetch would show.
// (Compared as real times: the phone writes "…12.123Z", the server "…12.123456+00:00".)
const time = (iso: string | null) => (iso ? Date.parse(iso) : 0);
const newestFirst = (a: string | null, b: string | null) => time(b) - time(a);
export function sortList(items: ListItem[]): ListItem[] {
  return [...items].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const byTime = a.done ? newestFirst(a.doneAt, b.doneAt) : newestFirst(a.createdAt, b.createdAt);
    return byTime || a.id.localeCompare(b.id); // same time? any fixed order, so rows never swap places
  });
}

// ─── The device copy ─────────────────────────────────────────────────────────
// Remembers which suite it was for, so a copy from an old suite is ignored.
type CachedList = { suiteId: string; items: ListItem[] };
const CACHE_KEY = 'den.shoppingList';

export async function readCachedList(userId: string, suiteId: string): Promise<ListItem[] | null> {
  const cached = await readCache<CachedList>(CACHE_KEY, userId);
  return cached?.suiteId === suiteId ? cached.items : null;
}

export const writeCachedList = (userId: string, suiteId: string, items: ListItem[]) =>
  writeCache<CachedList>(CACHE_KEY, userId, { suiteId, items });

// ─── Talking to the database ─────────────────────────────────────────────────

async function signedIn(): Promise<boolean> {
  const { data } = await supabase.auth.getSession(); // read from the device, no network
  return !!data.session;
}

// supabase-js reports "couldn't reach the server at all" as status 0.
function problemFrom(error: PostgrestError, status: number, what: string): ListProblem {
  if (status === 0) return 'offline';
  // The database's `raise exception 'list_full'` arrives as code P0001 with the word as the message.
  if (error.code === 'P0001' && error.message === 'list_full') return 'full';
  if (__DEV__) console.warn(`[den] ${what} failed:`, error.code, error.message);
  return 'unknown';
}

export type ItemRow = {
  id: string;
  name: string;
  added_by: string | null;
  done: boolean;
  done_at: string | null;
  created_at: string;
};
// (Live updates use it too: src/state/ShoppingList.tsx.)
export const fromRow = (row: ItemRow): ListItem => ({
  id: row.id,
  name: row.name,
  addedBy: row.added_by,
  done: row.done,
  doneAt: row.done_at,
  createdAt: row.created_at,
});

export async function fetchList(): Promise<ListFetchResult> {
  if (!(await signedIn())) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase
    .from('shopping_items')
    .select('id, name, added_by, done, done_at, created_at')
    .is('deleted_at', null); // hidden (swiped away) items stay out

  if (error) return { ok: false, reason: problemFrom(error, status, 'fetchList') };
  return { ok: true, items: sortList((data as ItemRow[]).map(fromRow)) };
}

// `added_by` isn't sent: the database fills it in with whoever's signed in (and refuses anyone else).
export async function addListItem(item: { id: string; suiteId: string; name: string }): Promise<ListAddResult> {
  if (!(await signedIn())) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase
    .from('shopping_items')
    .insert({ id: item.id, suite_id: item.suiteId, name: item.name })
    .select('created_at') // the server's clock, so everyone sorts it the same way
    .single();

  if (error) return { ok: false, reason: problemFrom(error, status, 'addListItem') };
  return { ok: true, createdAt: data.created_at };
}

// An update that matched no rows isn't an error to the database, so we ask for the id back:
// none = the item's gone.
async function updateItem(id: string, changes: Record<string, unknown>, what: string): Promise<ListSaveResult> {
  if (!(await signedIn())) return { ok: false, reason: 'signedOut' };

  const { data, error, status } = await supabase.from('shopping_items').update(changes).eq('id', id).select('id');

  if (error) return { ok: false, reason: problemFrom(error, status, what) };
  return data.length > 0 ? { ok: true } : { ok: false, reason: 'gone' };
}

export const setItemDone = (id: string, done: boolean, doneAt: string | null) =>
  updateItem(id, { done, done_at: doneAt }, 'setItemDone');

export const setItemHidden = (id: string, hidden: boolean) =>
  updateItem(id, { deleted_at: hidden ? new Date().toISOString() : null }, 'setItemHidden');
