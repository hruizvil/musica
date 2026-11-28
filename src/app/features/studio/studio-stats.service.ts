import { Injectable, computed, inject, signal } from '@angular/core';
import { DAY_MS, DailyStats, FirebaseService, UserActivity } from '../../core/services/firebase.service';
import { DataService } from '../../core/services/data.service';
import { StudioService } from './studio.service';

/** Days in the chosen range; 0 is all time. */
export type StatsRange = 7 | 30 | 0;

/** The chart never draws more bars than this, even for all time. */
const MAX_BARS = 90;

/** Days are UTC (see stats_daily in firestore.rules), so "today" turns over at 4–5 pm Pacific. */
const todayNumber = () => Math.floor(Date.now() / DAY_MS);

export function dayLabel(day: number): string {
  return new Date(day * DAY_MS).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * The admin's Listeners numbers. Plays, views and toque videos come from the daily
 * counters the public site writes; members, likes and learned from the user documents.
 * Everything loads in one go (one small doc per day) and is summed here for any range.
 */
@Injectable({ providedIn: 'root' })
export class StudioStatsService {
  private fb = inject(FirebaseService);
  private data = inject(DataService);
  private studio = inject(StudioService);

  readonly range = signal<StatsRange>(30);
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly days = signal<DailyStats[]>([]);
  private readonly users = signal<UserActivity[]>([]);

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [days, users] = await Promise.all([this.fb.getDailyStats(), this.fb.getUserActivity()]);
      this.days.set(days);
      this.users.set(users);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** The first day anything was counted; null until the first count. */
  readonly firstDay = computed(() => this.days()[0]?.day ?? null);

  /** The chosen range as inclusive day numbers. */
  private readonly span = computed(() => {
    const to = todayNumber();
    const r = this.range();
    return { from: r ? to - r + 1 : Math.min(this.firstDay() ?? to, to), to };
  });

  private readonly totals = computed(() => this.sum(this.span().from, this.span().to));

  /** Plays in the period just before this one, when all of it was being counted. */
  private readonly previousPlays = computed(() => {
    const r = this.range(); const first = this.firstDay();
    const from = this.span().from - r;
    if (!r || first === null || first > from) return null;
    return this.kindTotal(this.sum(from, from + r - 1), 'play');
  });

  readonly plays = computed(() => this.kindTotal(this.totals(), 'play'));
  readonly views = computed(() => this.kindTotal(this.totals(), 'view'));
  readonly toqueViews = computed(() => this.kindTotal(this.totals(), 'toque'));

  /** "+18% vs previous 30 days", or null when there is no full previous period to compare. */
  readonly playsChange = computed(() => {
    const prev = this.previousPlays();
    if (!prev) return null;
    const pct = Math.round((this.plays() - prev) / prev * 100);
    return { text: `${pct >= 0 ? '+' : '−'}${Math.abs(pct)}% vs previous ${this.range()} days`, up: pct >= 0 };
  });

  /** Set when counting began inside the chosen range, so the totals cover fewer days. */
  readonly countingSince = computed(() => {
    const first = this.firstDay();
    return first !== null && first > this.span().from ? dayLabel(first) : null;
  });

  readonly members = computed(() => {
    const days = this.range() === 30 ? 30 : 7;
    const since = Date.now() - days * DAY_MS;
    const recent = this.users().filter(u => u.createdAt && Date.parse(u.createdAt) >= since).length;
    return { total: this.users().length, recent, label: days === 30 ? 'in the last 30 days' : 'this week' };
  });

  readonly chart = computed(() => {
    const { to } = this.span();
    const from = Math.max(this.span().from, to - MAX_BARS + 1);
    const byDay = new Map(this.days().map(d => [d.day, d.counts]));
    const bars: { day: number; n: number; label: string; today: boolean }[] = [];
    for (let day = from; day <= to; day++) {
      const counts = byDay.get(day) ?? {};
      bars.push({ day, n: this.kindTotal(counts, 'play'), label: dayLabel(day), today: day === to });
    }
    const max = Math.max(1, ...bars.map(b => b.n));
    return { bars: bars.map(b => ({ ...b, pct: b.n / max * 100 })), max, start: dayLabel(from) };
  });

  private readonly likes = computed(() => this.tally(u => u.favorites));
  private readonly learned = computed(() => this.tally(u => u.learned));

  /** Every live song with its numbers; likes and learned are all-time, the counts follow the range. */
  private readonly songRows = computed(() => {
    const t = this.totals();
    return this.studio.songs().map(s => ({
      id: s.id,
      title: s.title,
      hasVideo: !!s.audioLinks?.youtube,
      views: t.get('view_' + s.id) ?? 0,
      plays: t.get('play_' + s.id) ?? 0,
      likes: this.likes().get(s.id) ?? 0,
      learned: this.learned().get(s.id) ?? 0,
    }));
  });

  readonly topSongs = computed(() => this.songRows()
    .filter(s => s.views || s.plays)
    .sort((a, b) => b.views - a.views || b.plays - a.plays)
    .slice(0, 6));

  /** Liked more often than learned: the songs people want but haven't picked up. */
  readonly likedNotLearned = computed(() => this.songRows()
    .filter(s => s.likes > s.learned)
    .sort((a, b) => (b.likes - b.learned) - (a.likes - a.learned) || b.likes - a.likes)
    .slice(0, 3));

  readonly topToques = computed(() => {
    const rows = this.data.toques()
      .map(t => ({ id: t.id, name: t.name, n: this.totals().get('toque_' + t.id) ?? 0 }))
      .filter(t => t.n)
      .sort((a, b) => b.n - a.n)
      .slice(0, 4);
    const max = rows[0]?.n ?? 1;
    return rows.map(t => ({ ...t, pct: t.n / max * 100 }));
  });

  private sum(from: number, to: number): Map<string, number> {
    const totals = new Map<string, number>();
    for (const { day, counts } of this.days()) {
      if (day < from || day > to) continue;
      for (const [key, n] of Object.entries(counts)) totals.set(key, (totals.get(key) ?? 0) + n);
    }
    return totals;
  }

  private kindTotal(counts: Map<string, number> | Record<string, number>, kind: string): number {
    let total = 0;
    const entries = counts instanceof Map ? counts.entries() : Object.entries(counts);
    for (const [key, n] of entries) if (key.startsWith(kind + '_')) total += n;
    return total;
  }

  private tally(pick: (u: UserActivity) => string[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const u of this.users()) for (const id of pick(u)) counts.set(id, (counts.get(id) ?? 0) + 1);
    return counts;
  }
}
