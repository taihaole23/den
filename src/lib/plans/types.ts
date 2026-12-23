// The shapes plans come in, everywhere in the app. (How they're saved: supabase/migrations/0029_plans.sql.)

// null = hasn't answered yet.
export type Answer = 'in' | 'no' | null;

export type Plan = {
  id: string;
  hostId: string;
  title: string;
  start: Date;
  end: Date;
  people: { userId: string; answer: Answer }[]; // the host is in here too, always 'in'
};

// A suitemate is busy then, with a plan I'm not invited to. That's all I may know about it.
export type BusySlot = { userId: string; start: Date; end: Date };

// Why something didn't work.
//   moved   = the host changed the time while I was looking at the old one
//   over    = it already ended
//   gone    = cancelled, or I'm not on it any more
//   tooMany = I already have 20 plans coming up
export type PlanProblem = 'offline' | 'signedOut' | 'moved' | 'over' | 'gone' | 'tooMany' | 'unknown';

// What "make a plan" and "change it" send. `people` leaves me (the host) out.
export type PlanDraft = { title: string; start: Date; end: Date; people: string[] };
