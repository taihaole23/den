// =====================================================================
// den. — supabase/functions/send-pings/gather.ts
//
// Collects what there is to send from each kind of ping (status, plans), one after the
// other. If one kind breaks, say because its database function isn't there yet, the other
// kind still goes out, and so does anything the broken one had already claimed: claimed
// pings are never handed out again, so dropping them would lose them for good.
//
// Gives back what went wrong ("plans: …"), empty when all is well.
// No Deno-only features here, so supabase/tests/plan_pings_check.mjs can test it in Node.
// =====================================================================

type Add<T> = (messages: T[]) => void; // one ping = one group of messages (one per phone)

export async function gather<T>(
  pings: T[][],
  kinds: Record<string, (add: Add<T>) => Promise<void>>,
): Promise<string[]> {
  const failed: string[] = [];
  for (const [kind, collect] of Object.entries(kinds)) {
    try {
      await collect((messages) => {
        if (messages.length > 0) pings.push(messages);
      });
    } catch (e) {
      failed.push(`${kind}: ${e instanceof Error ? e.message : 'unknown'}`);
    }
  }
  return failed;
}
