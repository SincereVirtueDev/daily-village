// A private on-device streak. This is not a Reddit account streak or leaderboard.
export function recordStreak(previous, day) {
  const current = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(current) || new Date(current).toISOString().slice(0,10)!==day) throw new Error('Invalid day');
  const prior=typeof previous?.lastDay==='string' ? Date.parse(`${previous.lastDay}T00:00:00Z`) : NaN;
  if (!Number.isFinite(prior) || new Date(prior).toISOString().slice(0,10)!==previous.lastDay || !Number.isSafeInteger(previous.count) || previous.count<1) return {lastDay:day,count:1};
  if (previous.lastDay >= day) return previous;
  const yesterday = new Date(current-86400000).toISOString().slice(0,10);
  return {lastDay:day,count:previous.lastDay===yesterday ? previous.count+1 : 1};
}
