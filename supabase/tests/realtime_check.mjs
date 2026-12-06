// =====================================================================
// den. — supabase/tests/realtime_check.mjs   (security review, finding 7)
//
// Can a SIGNED-OUT stranger, with only the app's publishable key, use
// den-dev's Realtime to pass messages around? They shouldn't.
//
// It joins a made-up channel, sends itself one message, and waits 8 s:
//   ECHO RECEIVED  → strangers can use Realtime as a free relay   → FAIL
//   refused / no echo                                               → PASS
// It tries twice: a public channel, and a private one.
// Nothing is saved anywhere; the message only goes to this script.
//
// Run from the project folder:
//   node --env-file=.env.local supabase/tests/realtime_check.mjs
// =====================================================================

import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
if (!url || !key) {
  console.error('No Supabase URL/key found. Run with: node --env-file=.env.local supabase/tests/realtime_check.mjs');
  process.exit(2);
}

// Signed out: no session is saved or loaded.
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

function probe(isPrivate) {
  const label = isPrivate ? 'private channel' : 'public channel ';
  return new Promise((resolve) => {
    let joined = 'never joined';
    const channel = supabase.channel(`den-probe-${Math.random().toString(36).slice(2)}`, {
      config: { private: isPrivate, broadcast: { self: true } },
    });
    const finish = (echoed, details) => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
      resolve({ label, pass: !echoed, details });
    };
    const timer = setTimeout(() => finish(false, `no echo in 8 s (${joined})`), 8000);
    channel
      .on('broadcast', { event: 'probe' }, () => finish(true, 'ECHO RECEIVED: strangers can relay messages'))
      .subscribe((state, error) => {
        if (state === 'SUBSCRIBED') {
          joined = 'joined, but nothing came back';
          channel.send({ type: 'broadcast', event: 'probe', payload: { hi: 'from a signed-out stranger' } });
        } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
          finish(false, `refused: ${state}${error ? ` (${error.message})` : ''}`);
        }
      });
  });
}

const results = [await probe(false), await probe(true)];
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.label}  ${r.details}`);
const allPass = results.every((r) => r.pass);
console.log(allPass ? 'PASS  summary: signed-out strangers can\'t use den. Realtime' : 'FAIL  summary: Realtime is still an open relay');
process.exit(allPass ? 0 : 1);
