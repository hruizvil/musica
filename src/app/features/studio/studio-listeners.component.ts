import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatsRange, StudioStatsService } from './studio-stats.service';

const TILE = 'rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] p-3.5 md:p-4';
const TILE_LABEL = 'text-[11px] font-extrabold tracking-[0.08em] uppercase text-[var(--n-tx3)]';
const TILE_VALUE = 'n-disp text-[26px] md:text-[30px] font-semibold tabular-nums leading-tight mt-1';
const CARD = 'rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] overflow-hidden';
const NO_VIDEO = 'rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap bg-[var(--n-warn-bg)] text-[var(--n-warn)]';

/** The overview's Listeners section: who signed up and what gets played, for a chosen range. */
@Component({
  selector: 'app-studio-listeners',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section aria-labelledby="listeners-h" class="flex flex-col gap-3 md:gap-3.5">
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex-1 min-w-[220px]">
          <h2 id="listeners-h" class="n-disp text-[18px] font-semibold">Listeners</h2>
          <div class="text-[12.5px] text-[var(--n-tx3)]">
            @if (stats.countingSince(); as since) { Counting since {{ since }}, so this covers fewer days. }
            @else { Plays, views and toque videos on the public site. Your own visits as admin don't count. }
          </div>
        </div>
        <div role="group" aria-label="Time range" class="inline-flex p-[3px] rounded-full bg-[var(--n-raise)]">
          @for (r of ranges; track r.value) {
            <button type="button" (click)="stats.range.set(r.value)" [attr.aria-pressed]="stats.range() === r.value"
              class="rounded-full px-3.5 py-1.5 text-[13px]"
              [class]="stats.range() === r.value ? 'bg-[var(--n-surf)] font-extrabold text-[var(--n-tx)] shadow-[0_1px_2px_rgba(0,0,0,0.12)]' : 'font-bold text-[var(--n-tx2)]'">{{ r.label }}</button>
          }
        </div>
      </div>

      @if (stats.state() === 'error') {
        <div [class]="card + ' px-4 py-4 flex flex-wrap items-center gap-3'">
          <span class="flex-1 text-[var(--n-tx2)]">Couldn't load the stats. Check the connection and try again.</span>
          <button type="button" (click)="stats.load()" class="rounded-full border border-[var(--n-line)] px-4 py-2 font-bold text-[14px]">Try again</button>
        </div>
      } @else {
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-3.5" [class.opacity-50]="loading()" [attr.aria-busy]="loading()">
          <a routerLink="/admin/members" [class]="tile + ' hover:border-[var(--n-acc)]'">
            <div [class]="tileLabel">Members</div>
            <div [class]="tileValue">{{ stats.members().total }}</div>
            <div class="text-[12.5px]" [class]="stats.members().recent ? 'text-[var(--n-ok)] font-bold' : 'text-[var(--n-tx3)]'">+{{ stats.members().recent }} {{ stats.members().label }}</div>
          </a>
          <div [class]="tile">
            <div [class]="tileLabel">Plays</div>
            <div [class]="tileValue">{{ stats.plays().toLocaleString('en-US') }}</div>
            @if (stats.playsChange(); as c) {
              <div class="text-[12.5px] font-bold" [class]="c.up ? 'text-[var(--n-ok)]' : 'text-[var(--n-warn)]'">{{ c.text }}</div>
            } @else { <div class="text-[12.5px] text-[var(--n-tx3)]">Songs and toque demos</div> }
          </div>
          <div [class]="tile">
            <div [class]="tileLabel">Song page views</div>
            <div [class]="tileValue">{{ stats.views().toLocaleString('en-US') }}</div>
            <div class="text-[12.5px] text-[var(--n-tx3)]">Once per visit</div>
          </div>
          <div [class]="tile">
            <div [class]="tileLabel">Toque videos</div>
            <div [class]="tileValue">{{ stats.toqueViews().toLocaleString('en-US') }}</div>
            <div class="text-[12.5px] text-[var(--n-tx3)]">Demo videos played</div>
          </div>
        </div>

        @if (stats.state() === 'ready') {
          <div class="grid lg:grid-cols-[1.6fr_1fr] gap-3 md:gap-4">
            <div [class]="card + ' px-4 py-3.5 flex flex-col gap-3'">
              <h3 class="font-bold text-[15px]">Plays per day</h3>
              @if (stats.chart(); as c) {
                <div class="flex gap-2.5">
                  <div class="flex flex-col justify-between h-[130px] md:h-[150px] text-[11px] text-[var(--n-tx3)] tabular-nums text-right" aria-hidden="true"><span>{{ c.max }}</span><span>0</span></div>
                  <div class="flex-1 min-w-0 h-[130px] md:h-[150px] flex items-end gap-[2px] border-b border-[var(--n-line)]"
                       role="img" [attr.aria-label]="'Plays per day from ' + c.start + ' to today, at most ' + c.max + ' a day'">
                    @for (b of c.bars; track b.day) {
                      <div class="flex-1 rounded-t-[3px] min-h-[2px]" [style.height.%]="b.pct" [attr.title]="b.label + ': ' + b.n"
                           [class]="!b.n ? 'bg-[var(--n-line)]' : b.today ? 'bg-[var(--n-acc)]' : 'bg-[var(--n-acc)] opacity-60'"></div>
                    }
                  </div>
                </div>
                <div class="flex justify-between pl-7 text-[11px] text-[var(--n-tx3)]"><span>{{ c.start }}</span><span>Today</span></div>
              }
            </div>

            <div [class]="card">
              <h3 class="font-bold text-[15px] px-4 py-3">Most-watched toques</h3>
              @for (t of stats.topToques(); track t.id) {
                <div class="flex items-center gap-3 px-4 py-2.5 border-t border-[var(--n-line)]">
                  <div class="flex-1 min-w-0">
                    <div class="font-bold truncate">{{ t.name }}</div>
                    <div class="mt-1.5 h-1.5 rounded-full bg-[var(--n-raise)]"><div class="h-1.5 rounded-full bg-[var(--n-acc)]" [style.width.%]="t.pct"></div></div>
                  </div>
                  <span class="font-extrabold tabular-nums">{{ t.n }}</span>
                </div>
              } @empty {
                <div class="px-4 py-5 border-t border-[var(--n-line)] text-[var(--n-tx2)]">No toque videos played in this range.</div>
              }
            </div>
          </div>

          <div class="grid lg:grid-cols-[1.6fr_1fr] gap-3 md:gap-4">
            <div [class]="card">
              <div class="flex items-baseline px-4 py-3"><h3 class="font-bold text-[15px] flex-1">Top songs</h3><span class="text-[12px] text-[var(--n-tx3)]">by page views</span></div>
              @if (stats.topSongs().length) {
                <!-- Phone: one line of numbers per song -->
                <div class="sm:hidden">
                  @for (s of stats.topSongs(); track s.id; let i = $index) {
                    <a [routerLink]="['/admin/songs', s.id]" class="flex items-center gap-2.5 px-4 py-2.5 border-t border-[var(--n-line)]">
                      <span class="w-4 font-extrabold text-[var(--n-tx3)] tabular-nums">{{ i + 1 }}</span>
                      <div class="flex-1 min-w-0">
                        <div class="font-bold truncate">{{ s.title }}</div>
                        <div class="text-[12.5px] text-[var(--n-tx3)] tabular-nums">{{ s.views }} views · {{ s.plays }} plays · {{ s.likes }} likes · {{ s.learned }} learned</div>
                      </div>
                      @if (!s.hasVideo) { <span [class]="noVideo">No video</span> }
                    </a>
                  }
                </div>
                <div class="hidden sm:block overflow-x-auto">
                  <table class="w-full border-collapse tabular-nums">
                    <thead>
                      <tr class="text-[11px] font-extrabold tracking-[0.06em] uppercase text-[var(--n-tx3)]">
                        <th scope="col" class="text-left px-4 py-2 border-t border-[var(--n-line)]">Song</th>
                        <th scope="col" class="text-right px-2.5 py-2 border-t border-[var(--n-line)]">Views</th>
                        <th scope="col" class="text-right px-2.5 py-2 border-t border-[var(--n-line)]">Plays</th>
                        <th scope="col" class="text-right px-2.5 py-2 border-t border-[var(--n-line)]">Likes</th>
                        <th scope="col" class="text-right px-4 py-2 border-t border-[var(--n-line)]">Learned</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (s of stats.topSongs(); track s.id) {
                        <tr>
                          <td class="px-4 py-2.5 border-t border-[var(--n-line)]">
                            <span class="flex items-center gap-2 min-w-0">
                              <a [routerLink]="['/admin/songs', s.id]" class="font-bold truncate hover:underline">{{ s.title }}</a>
                              @if (!s.hasVideo) { <span [class]="noVideo">No video</span> }
                            </span>
                          </td>
                          <td class="text-right px-2.5 py-2.5 border-t border-[var(--n-line)]">{{ s.views }}</td>
                          <td class="text-right px-2.5 py-2.5 border-t border-[var(--n-line)]">{{ s.plays }}</td>
                          <td class="text-right px-2.5 py-2.5 border-t border-[var(--n-line)]">{{ s.likes }}</td>
                          <td class="text-right px-4 py-2.5 border-t border-[var(--n-line)]">{{ s.learned }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              } @else {
                <div class="px-4 py-5 border-t border-[var(--n-line)] text-[var(--n-tx2)]">No song views or plays in this range yet.</div>
              }
            </div>

            <div [class]="card">
              <div class="px-4 py-3">
                <h3 class="font-bold text-[15px]">Liked, but not learned yet</h3>
                <div class="text-[12.5px] text-[var(--n-tx3)] mt-0.5">People want these. A video usually helps.</div>
              </div>
              @for (s of stats.likedNotLearned(); track s.id) {
                <a [routerLink]="['/admin/songs', s.id]" class="flex items-center gap-3 px-4 py-2.5 border-t border-[var(--n-line)] hover:bg-[var(--n-bg)]">
                  <div class="flex-1 min-w-0">
                    <div class="font-bold truncate">{{ s.title }}</div>
                    <div class="text-[12.5px] text-[var(--n-tx3)]">{{ s.likes }} {{ s.likes === 1 ? 'like' : 'likes' }} · {{ s.learned }} learned{{ s.hasVideo ? '' : ' · no video' }}</div>
                  </div>
                  <span class="font-bold text-[13px] text-[var(--n-acc-tx)] whitespace-nowrap">{{ s.hasVideo ? 'Open' : 'Add video' }} →</span>
                </a>
              } @empty {
                <div class="px-4 py-5 border-t border-[var(--n-line)] text-[var(--n-tx2)]">Nothing waiting: every liked song has been learned.</div>
              }
            </div>
          </div>
        }
      }
    </section>
  `,
})
export class StudioListenersComponent {
  readonly stats = inject(StudioStatsService);
  readonly tile = TILE;
  readonly tileLabel = TILE_LABEL;
  readonly tileValue = TILE_VALUE;
  readonly card = CARD;
  readonly noVideo = NO_VIDEO;
  readonly ranges: { value: StatsRange; label: string }[] = [
    { value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 0, label: 'All time' },
  ];

  constructor() {
    void this.stats.load();
  }

  loading(): boolean { return this.stats.state() === 'loading'; }
}
