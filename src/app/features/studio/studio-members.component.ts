import { Component, computed, inject, signal } from '@angular/core';
import { FirebaseService, Member } from '../../core/services/firebase.service';

/** The admin's member list: who has signed in, newest first. Names and emails are visible
 *  only to admins (enforced by the users rule in firestore.rules). */
@Component({
  selector: 'app-studio-members',
  standalone: true,
  template: `
    <div class="max-w-[900px] px-4 md:px-8 py-5 md:py-7 pb-28 md:pb-10 flex flex-col gap-5">
      <div>
        <h1 class="n-disp text-[21px] md:text-[25px] font-semibold tracking-[-0.01em]">Members</h1>
        <p class="m-0 mt-1 text-[14px] text-[var(--n-tx2)]">
          @if (state() === 'ready') { {{ members().length }} {{ members().length === 1 ? 'person has' : 'people have' }} signed in · newest first }
          @else { Everyone who has signed in, newest first. }
        </p>
      </div>

      @if (state() === 'loading') {
        <div class="rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] px-4 py-10 text-center text-[var(--n-tx2)]">Loading…</div>
      } @else if (state() === 'error') {
        <div class="rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] px-4 py-4 flex flex-wrap items-center gap-3">
          <span class="flex-1 text-[var(--n-tx2)]">Couldn't load the members. Check the connection and try again.</span>
          <button type="button" (click)="load()" class="rounded-full border border-[var(--n-line)] px-4 py-2 font-bold text-[14px]">Try again</button>
        </div>
      } @else if (!members().length) {
        <div class="rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] px-4 py-10 text-center text-[var(--n-tx2)]">No one has signed in yet.</div>
      } @else {
        <div class="rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] overflow-hidden">
          @for (m of members(); track m.uid; let first = $first) {
            <div class="flex items-center gap-3 px-3 md:px-4 py-3 border-[var(--n-line)]" [class.border-t]="!first">
              <span class="w-10 h-10 shrink-0 rounded-full grid place-items-center font-extrabold text-[15px] bg-[var(--n-raise)] text-[var(--n-tx2)]">{{ initial(m) }}</span>
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="font-bold truncate">{{ m.name || 'No name' }}</span>
                  @if (m.membershipActive) { <span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold bg-[var(--n-ok-bg)] text-[var(--n-ok)]">Member</span> }
                </div>
                <div class="text-[12.5px] text-[var(--n-tx3)] truncate">{{ m.email || 'No email' }}</div>
              </div>
              <div class="shrink-0 text-right">
                <div class="text-[13px] font-semibold text-[var(--n-tx2)]">Last seen {{ lastSeen(m) }}</div>
                <div class="text-[12px] text-[var(--n-tx3)] tabular-nums">{{ joined(m) }} · {{ m.liked }} liked · {{ m.learned }} learned</div>
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class StudioMembersComponent {
  private fb = inject(FirebaseService);

  readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  private readonly rows = signal<Member[]>([]);

  /** Newest first; anyone with no sign-up date sorts to the end. */
  readonly members = computed(() => [...this.rows()].sort((a, b) =>
    (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0)));

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.rows.set(await this.fb.getMembers());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  initial(m: Member): string {
    const s = (m.name || m.email).trim();
    return s ? s.charAt(0).toUpperCase() : '?';
  }

  joined(m: Member): string {
    const d = m.createdAt ? new Date(m.createdAt) : null;
    return d && !Number.isNaN(d.getTime())
      ? 'joined ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'joined —';
  }

  /** Short relative time: Today / Yesterday / Nd ago / a date for older or missing stamps. */
  lastSeen(m: Member): string {
    const d = m.lastSeenAt ? new Date(m.lastSeenAt) : null;
    if (!d || Number.isNaN(d.getTime())) return '—';
    const days = Math.floor((this.startOfToday - this.startOf(d)) / 86_400_000);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 7) return days + ' days ago';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  private readonly startOfToday = this.startOf(new Date());
  private startOf(d: Date): number { return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
}
