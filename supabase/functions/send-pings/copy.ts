// =====================================================================
// den. — supabase/functions/send-pings/copy.ts
//
// What a status ping says. One line per status, in den.'s voice: the title is the
// news, the body is the little nudge underneath.
//
//   ┌──────────────────────────────┐
//   │ den.                         │
//   │ Jordan's asleep.             │  ← title(name)
//   │ Tiptoe mode.                 │  ← body
//   └──────────────────────────────┘
//
// These are ALL the statuses there are: the wheel on the Change status screen
// (statusOrder in src/lib/statusCopy.ts) and the database (statuses / ping_queue
// check constraints) both have exactly these six. Adding one (e.g. "at the gym")
// means a migration + the app + a line here.
//
// Changing a line only needs a redeploy of send-pings (no app update, no build).
// =====================================================================

export type StatusKey = 'home' | 'sleeping' | 'studying' | 'guests' | 'out' | 'hang';

export const pingLines: Record<StatusKey, { title: (name: string) => string; body: string }> = {
  home: { title: (n) => `${n}'s home.`, body: 'The den just got cozier.' },
  sleeping: { title: (n) => `${n}'s asleep.`, body: 'Tiptoe mode.' },
  studying: { title: (n) => `${n}'s studying.`, body: 'Inside voices, please.' },
  guests: { title: (n) => `${n}'s got guests over.`, body: 'Maybe skip the towel walk.' },
  out: { title: (n) => `${n}'s out.`, body: 'Back later.' },
  hang: { title: (n) => `${n}'s down to hang.`, body: 'Go say hi.' },
};

export function isStatusKey(s: string): s is StatusKey {
  return Object.hasOwn(pingLines, s);
}
