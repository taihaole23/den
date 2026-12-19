// =====================================================================
// den. — supabase/functions/poke/copy.ts
//
// What a poke says. The title is who; the body is one of these lines, picked at random,
// so a second poke doesn't read like a copy of the first.
//
//   ┌──────────────────────────────┐
//   │ den.                  [face] │
//   │ Erin poked you.              │  ← pokeTitle(name)
//   │ Boop.                        │  ← one of pokeBodies
//   └──────────────────────────────┘
//
// Changing a line only needs a redeploy of poke (no app update, no build).
// =====================================================================

export const pokeTitle = (name: string) => `${name} poked you.`;

export const pokeBodies = [
  'Boop.',
  "That's it. That's the poke.",
  'Just checking you exist.',
  'Poke received. No further action required.',
  'Somebody misses you. A little.',
  'Consider yourself booped.',
];

// rand is only a parameter so the test can pick the edges.
export function pickBody(rand: () => number = Math.random): string {
  return pokeBodies[Math.min(Math.floor(rand() * pokeBodies.length), pokeBodies.length - 1)];
}
