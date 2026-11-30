import { Component, ElementRef, OnDestroy, computed, effect, input, output, signal, untracked, viewChild } from '@angular/core';
import { PartTime } from '../../core/models/song.model';
import { YtPlayer, loadYouTubeApi } from '../../shared/components/youtube-embed/youtube-api';
import { PartBlock, songPartBlocks } from '../novo-design/novo-data';
import { NovoIconComponent } from '../novo-design/novo-ui';
import { clampVolume, readStoredVolume, volumeIconFor, writeStoredVolume } from '../novo-design/volume';

interface YtControls extends YtPlayer { pauseVideo(): void; setVolume(v: number): void; mute(): void; unMute(): void; }

const YT_PLAYING = 1;

/** "1:05.5" from 65.5 seconds. */
export function partClock(t: number): string {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/** Seconds from "1:05.5", "1:05" or "65.5"; null when it can't be read. */
export function parsePartClock(text: string): number | null {
  const m = text.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const t = (m[1] ? Number(m[1]) * 60 : 0) + Number(m[2]);
  return Number.isFinite(t) ? Math.round(t * 10) / 10 : null;
}

/**
 * Timing the parts listeners can loop: the song's video plays here, and each verse and the
 * chorus gets "Starts now" / "Ends now" taps. Times can be fine-tuned by typing. The parts
 * belong to the draft and save with the song.
 */
@Component({
  selector: 'app-studio-parts',
  standalone: true,
  imports: [NovoIconComponent],
  template: `
    <section class="rounded-2xl border border-[var(--n-line)] bg-[var(--n-surf)] p-4 md:p-5 flex flex-col gap-4" aria-labelledby="parts-h">
      <div class="flex flex-col gap-1">
        <h2 id="parts-h" class="n-disp text-[17px] font-semibold">Parts to loop</h2>
        <p class="m-0 text-[13.5px] text-[var(--n-tx2)]">Time the chorus and each verse, and listeners get a Loop button on them on the song page.</p>
      </div>

      @if (!videoId()) {
        <p class="m-0 text-[14px] text-[var(--n-tx3)]">Add the song's video first: parts are times in its video.</p>
      } @else if (!blocks().length) {
        <p class="m-0 text-[14px] text-[var(--n-tx3)]">Add the lyrics first: the chorus and each verse can then be timed.</p>
      } @else {
        <div class="grid md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-5 items-start">
          <div class="flex flex-col gap-2.5 md:sticky md:top-32">
            <div class="aspect-video rounded-xl overflow-hidden bg-[#1b1c20]"><div #host class="w-full h-full"></div></div>
            <div class="flex items-center gap-2">
              <button type="button" (click)="toggle()" [disabled]="!ready()" [attr.aria-label]="playing() ? 'Pause' : 'Play'"
                class="w-11 h-11 rounded-xl bg-[var(--n-acc)] text-[#101114] grid place-items-center disabled:opacity-40"><app-novo-icon [name]="playing() ? 'pause' : 'play'" [size]="17" /></button>
              <button type="button" (click)="nudge(-5)" [disabled]="!ready()" class="h-11 px-3 rounded-xl border border-[var(--n-line)] font-bold text-[13px] disabled:opacity-40">− 5 s</button>
              <button type="button" (click)="nudge(5)" [disabled]="!ready()" class="h-11 px-3 rounded-xl border border-[var(--n-line)] font-bold text-[13px] disabled:opacity-40">+ 5 s</button>
              <div class="relative ml-auto">
                <button type="button" (click)="volumeOpen.set(!volumeOpen())" [disabled]="!ready()" [attr.aria-expanded]="volumeOpen()" aria-label="Volume"
                  class="w-11 h-11 rounded-xl border border-[var(--n-line)] grid place-items-center text-[var(--n-tx2)] disabled:opacity-40" [style.background]="volumeOpen() ? 'var(--n-raise)' : null"><app-novo-icon [name]="volumeIcon()" [size]="18" /></button>
                @if (volumeOpen()) {
                  <div class="absolute bottom-full right-0 mb-2 w-[220px] rounded-2xl bg-[var(--n-surf)] border border-[var(--n-line)] shadow-[0_18px_50px_rgba(0,0,0,0.25)] p-3 flex items-center gap-2.5 z-10">
                    <button type="button" (click)="toggleMute()" [attr.aria-label]="muted() ? 'Unmute' : 'Mute'" class="w-8 h-8 shrink-0 rounded-full grid place-items-center text-[var(--n-tx2)]"><app-novo-icon [name]="volumeIcon()" [size]="18" /></button>
                    <input type="range" min="0" max="100" step="1" [value]="muted() ? 0 : volume()" (input)="setVol(+$any($event.target).value)" aria-label="Volume" class="flex-1 h-1.5 cursor-pointer accent-[var(--n-acc)]" />
                    <span class="w-7 text-right text-[12px] font-bold tabular-nums text-[var(--n-tx3)]">{{ muted() ? 0 : volume() }}</span>
                  </div>
                }
              </div>
              <span class="font-extrabold tabular-nums text-[15px]" aria-live="off">{{ clock(now()) }}</span>
            </div>
            <p class="m-0 text-[12.5px] text-[var(--n-tx3)]">Play the video. As each part goes by, tap <b class="text-[var(--n-tx2)]">Starts now</b>, then <b class="text-[var(--n-tx2)]">Ends now</b>.</p>
          </div>

          <div class="flex flex-col gap-2.5">
            @for (b of blocks(); track b.key) {
              <div class="rounded-xl p-3 flex flex-col gap-2 border" [class]="blockClass(b)">
                <div class="flex items-center gap-2 min-h-[32px]">
                  <span class="text-[11px] font-extrabold tracking-[0.08em] uppercase" [class]="b.kind === 'coro' ? 'text-[var(--n-acc-tx)]' : 'text-[var(--n-tx3)]'">{{ name(b) }}</span>
                  @if (parts()[b.key]; as p) {
                    <span class="font-extrabold tabular-nums text-[13px] text-[var(--n-ok)]">{{ clock(p.start) }} – {{ clock(p.end) }}</span>
                  } @else if (pending()?.key !== b.key) {
                    <span class="text-[12.5px] text-[var(--n-tx3)]">Not timed</span>
                  }
                  <span class="flex-1"></span>
                  @if (parts()[b.key]) {
                    <button type="button" (click)="preview(b.key)" [disabled]="!ready()" [attr.aria-label]="'Play ' + name(b)" class="w-9 h-9 rounded-full bg-[var(--n-raise)] grid place-items-center disabled:opacity-40"><app-novo-icon name="play" [size]="13" /></button>
                    <button type="button" (click)="clear(b.key)" [attr.aria-label]="'Clear the times for ' + name(b)" class="w-9 h-9 rounded-full grid place-items-center text-[var(--n-tx3)]"><app-novo-icon name="trash" [size]="15" /></button>
                  }
                </div>
                <div class="text-[14px] font-semibold truncate">{{ b.firstLine }}</div>

                @if (pending(); as pe) {
                  @if (pe.key === b.key) {
                    <div class="grid grid-cols-2 gap-2">
                      <button type="button" (click)="startNow(b.key)" class="min-h-[44px] rounded-xl border border-[var(--n-line)] bg-[var(--n-raise)] font-bold text-[13.5px] tabular-nums">Started {{ clock(pe.start) }} · again</button>
                      <button type="button" (click)="endNow(b.key)" class="min-h-[44px] rounded-xl bg-[var(--n-acc)] text-[#101114] font-extrabold text-[13.5px]">Ends now</button>
                    </div>
                  }
                }
                @if (pending()?.key !== b.key) {
                  <div class="flex flex-wrap items-center gap-2">
                    <button type="button" (click)="startNow(b.key)" [disabled]="!ready()"
                      class="min-h-[40px] px-4 rounded-full font-bold text-[13.5px] disabled:opacity-40"
                      [class]="parts()[b.key] ? 'border border-[var(--n-line)] text-[var(--n-tx2)]' : 'bg-[var(--n-acc)] text-[#101114]'">{{ parts()[b.key] ? 'Retime' : 'Starts now' }}</button>
                    @if (parts()[b.key]; as p) {
                      <label class="flex items-center gap-1.5 text-[12.5px] text-[var(--n-tx3)]">Start
                        <input class="s-field !w-[84px] !py-1.5 tabular-nums" [value]="clock(p.start)" (change)="type(b.key, 'start', $any($event.target).value, $event)" />
                      </label>
                      <label class="flex items-center gap-1.5 text-[12.5px] text-[var(--n-tx3)]">End
                        <input class="s-field !w-[84px] !py-1.5 tabular-nums" [value]="clock(p.end)" (change)="type(b.key, 'end', $any($event.target).value, $event)" />
                      </label>
                    }
                  </div>
                }
              </div>
            }

            @if (orphans().length) {
              <div class="rounded-xl border border-dashed border-[var(--n-line)] p-3 flex flex-wrap items-center gap-2 text-[13px] text-[var(--n-tx2)]">
                <span class="flex-1 min-w-[200px]">{{ orphans().length }} timed {{ orphans().length === 1 ? 'part no longer matches a verse' : 'parts no longer match a verse' }} (the lyrics changed). It won't show on the site.</span>
                <button type="button" (click)="dropOrphans()" class="rounded-full border border-[var(--n-line)] px-3 py-1.5 font-bold">Remove</button>
              </div>
            }
            @if (msg()) { <p class="m-0 text-[13px] font-semibold text-[var(--n-warn)]" role="status">{{ msg() }}</p> }
          </div>
        </div>
      }
    </section>
  `,
})
export class StudioPartsComponent implements OnDestroy {
  readonly videoId = input.required<string>();
  readonly lyrics = input.required<string>();
  readonly refrao = input.required<string>();
  readonly parts = input.required<Record<string, PartTime>>();
  readonly partsChange = output<Record<string, PartTime>>();

  private host = viewChild<ElementRef<HTMLElement>>('host');
  private player: YtControls | null = null;
  private loadedId = '';
  private ticker?: ReturnType<typeof setInterval>;
  /** While previewing a part: pause when the video reaches its end. */
  private previewEnd: number | null = null;

  readonly ready = signal(false);
  readonly playing = signal(false);
  readonly now = signal(0);
  /** Volume shares the per-device setting with the public player (same key). */
  readonly volume = signal(readStoredVolume());
  readonly muted = signal(false);
  readonly volumeOpen = signal(false);
  readonly volumeIcon = computed(() => volumeIconFor(this.volume(), this.muted()));
  /** A part whose start was tapped and whose end hasn't been yet. */
  readonly pending = signal<{ key: string; start: number } | null>(null);
  readonly msg = signal('');
  private msgTimer?: ReturnType<typeof setTimeout>;

  readonly blocks = computed(() => songPartBlocks({ lyrics: this.lyrics(), refrao: this.refrao() }));
  private readonly onlyCoro = computed(() => !this.lyrics().trim() && !!this.refrao().trim());
  readonly orphans = computed(() => {
    const keys = new Set(this.blocks().map(b => b.key));
    return Object.keys(this.parts()).filter(k => !keys.has(k));
  });

  readonly clock = partClock;

  constructor() {
    // (Re)load the player when the video or its host changes; the host only exists once there are blocks.
    effect(() => {
      const id = this.videoId(), el = this.host()?.nativeElement;
      untracked(() => this.mount(id, el));
    });
  }

  name(b: PartBlock): string {
    if (b.kind === 'coro') return 'Chorus';
    return this.onlyCoro() ? `Part ${b.n}` : `Verse ${b.n}`;
  }

  blockClass(b: PartBlock): string {
    if (this.pending()?.key === b.key) return 'border-[var(--n-acc)] border-2 bg-[var(--n-surf)]';
    return b.kind === 'coro' ? 'border-transparent bg-[var(--n-acc-bg)]' : 'border-[var(--n-line)] bg-[var(--n-surf)]';
  }

  toggle(): void {
    if (!this.player) return;
    this.previewEnd = null;
    if (this.playing()) this.player.pauseVideo(); else this.player.playVideo();
  }

  nudge(delta: number): void {
    if (!this.player) return;
    this.player.seekTo(Math.max(0, this.time() + delta), true);
  }

  setVol(v: number): void {
    const vol = clampVolume(v);
    this.volume.set(vol);
    writeStoredVolume(vol);
    if (this.muted() && vol > 0) { this.muted.set(false); this.player?.unMute(); }
    this.player?.setVolume(vol);
  }

  toggleMute(): void {
    const mute = !this.muted();
    this.muted.set(mute);
    if (mute) { this.player?.mute(); return; }
    this.player?.unMute();
    if (this.volume() === 0) this.setVol(50); else this.player?.setVolume(this.volume());
  }

  startNow(key: string): void {
    this.pending.set({ key, start: this.time() });
  }

  endNow(key: string): void {
    const p = this.pending();
    if (!p || p.key !== key) return;
    const end = this.time();
    if (end <= p.start + 0.5) { this.say('Let it play past the start first'); return; }
    this.pending.set(null);
    this.commit(key, { start: p.start, end });
  }

  /** A typed time; it has to read as a time and keep the end after the start. */
  type(key: string, field: 'start' | 'end', text: string, e: Event): void {
    const cur = this.parts()[key];
    const t = parsePartClock(text);
    const next = cur && t !== null ? { ...cur, [field]: t } : null;
    if (!next || next.end <= next.start + 0.5) {
      this.say(t === null ? 'Type a time like 1:05 or 1:05.5' : 'The end has to come after the start');
      if (cur) (e.target as HTMLInputElement).value = partClock(cur[field]);
      return;
    }
    this.commit(key, next);
  }

  preview(key: string): void {
    const p = this.parts()[key];
    if (!p || !this.player) return;
    this.player.seekTo(p.start, true);
    this.player.playVideo();
    this.previewEnd = p.end;
  }

  clear(key: string): void {
    const { [key]: _gone, ...rest } = this.parts();
    this.partsChange.emit(rest);
  }

  dropOrphans(): void {
    const keep = new Set(this.blocks().map(b => b.key));
    this.partsChange.emit(Object.fromEntries(Object.entries(this.parts()).filter(([k]) => keep.has(k))));
  }

  private commit(key: string, p: PartTime): void {
    this.partsChange.emit({ ...this.parts(), [key]: p });
  }

  private time(): number {
    return Math.round((this.player?.getCurrentTime() ?? this.now()) * 10) / 10;
  }

  private say(text: string): void {
    this.msg.set(text);
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => this.msg.set(''), 3500);
  }

  private mount(id: string, el: HTMLElement | undefined): void {
    if (!id || !el) { this.teardown(); return; }
    if (this.player && id !== this.loadedId) {
      this.loadedId = id;
      this.pending.set(null);
      this.player.cueVideoById({ videoId: id });
      return;
    }
    if (this.player) return;
    this.loadedId = id;
    loadYouTubeApi().then(YT => {
      if (this.player || !el.isConnected) return;
      this.player = new YT.Player(el, {
        videoId: id,
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1, origin: location.origin },
        events: {
          onReady: () => {
            this.ready.set(true);
            this.player?.setVolume(this.volume());
            if (this.muted()) this.player?.mute();
          },
          onStateChange: e => this.playing.set(e.data === YT_PLAYING),
        },
      }) as YtControls;
      this.ticker = setInterval(() => {
        const t = this.player?.getCurrentTime?.() ?? 0;
        this.now.set(t);
        if (this.previewEnd !== null && t >= this.previewEnd) { this.player?.pauseVideo(); this.previewEnd = null; }
      }, 200);
    }).catch(() => this.say('The video player couldn\'t load. Check the connection and reload the page.'));
  }

  private teardown(): void {
    clearInterval(this.ticker);
    this.player?.destroy();
    this.player = null;
    this.loadedId = '';
    this.ready.set(false);
    this.playing.set(false);
  }

  ngOnDestroy(): void {
    this.teardown();
    clearTimeout(this.msgTimer);
  }
}
