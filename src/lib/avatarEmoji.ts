// The emoji you can pick as your avatar (Settings → Profile → camera badge).
//
// The list itself is src/lib/avatarEmojiList.ts, generated from Unicode's own list by
// scripts/make-avatar-emoji.mjs. The database has the same list (private.avatar_emojis,
// 0014_avatar_emoji.sql + 0015) and refuses anything else, so the two must stay in step.

import { AVATAR_EMOJI_GROUPS } from './avatarEmojiList';

export { AVATAR_EMOJI_GROUPS };

export type AvatarEmoji = [emoji: string, name: string, keywords: string];

const ALL: AvatarEmoji[] = AVATAR_EMOJI_GROUPS.flatMap((g) => g.emoji);
const names = new Map(ALL.map(([emoji, name]) => [emoji, name]));

// Its name, for screen readers ("fox"). Unknown → undefined.
export const avatarEmojiName = (emoji: string) => names.get(emoji);

// Is this one of our avatar emoji? (A letter like "E" isn't.)
export const isAvatarEmoji = (text: string) => names.has(text);

// ─── Search ───
// Each emoji's searchable words: its name ("face with tears of joy") plus Unicode's everyday
// words for it ("lol", "haha", "laugh"…), split into single lowercase words. Worked out once.
const words = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const index = ALL.map((e) => ({ e, name: words(e[1]), all: words(`${e[1]} ${e[2]}`) }));

// Every emoji where each typed word starts one of its words ("cat" finds 🐱 and 😹, not 🏖️
// "vacation"). Ones whose NAME matches come first, so "fox" shows 🦊 before things merely
// tagged fox. Pasting an emoji finds that emoji.
export function searchAvatarEmoji(query: string): AvatarEmoji[] {
  const typed = query.trim();
  if (!typed) return [];
  if (names.has(typed)) return ALL.filter(([emoji]) => emoji === typed);
  const want = words(typed);
  if (want.length === 0) return [];
  const starts = (list: string[]) => want.every((w) => list.some((x) => x.startsWith(w)));
  const hits = index.filter((x) => starts(x.all));
  return [...hits.filter((x) => starts(x.name)), ...hits.filter((x) => !starts(x.name))].map((x) => x.e);
}
