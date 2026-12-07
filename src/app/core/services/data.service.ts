import { Injectable, PLATFORM_ID, TransferState, inject, computed, signal } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { Song } from '../models/song.model';
import { Stroke, Toque, ToquePattern } from '../models/toque.model';
import { DEFAULT_PATTERNS } from '../data/toque-patterns';
import { Video } from '../models/video.model';
import { FirebaseService, SongOverride } from './firebase.service';
import { SONG_SNAPSHOT, SONG_SNAPSHOT_STATE, SONG_SNAPSHOT_URL, SongCollections, SongSnapshot, fromSnapshot } from './songs-remote';

// Last server state, kept in localStorage so a refresh can hide deleted songs on
// the very first paint instead of showing them until Firestore answers.
const OVERRIDES_CACHE_KEY = 'capoeira-overrides-cache';
const EXTRA_CACHE_KEY = 'capoeira-extra-cache';
const PATTERNS_CACHE_KEY = 'capoeira-patterns-cache';
// The content version the cached song/pattern data corresponds to. While it matches the
// one live doc, a visit reuses the cache instead of re-reading every song (see reconcile).
const VERSION_CACHE_KEY = 'capoeira-content-version';

/** Old toque id -> the id that replaced it. "Banguela" was a misspelling of the
 *  Benguela this school actually plays; the two were separate entries for a while,
 *  and songs saved against the wrong one are still in Firestore. */
const RENAMED_TOQUES: Record<string, string> = {
  banguela: 'benguela',
};

@Injectable({ providedIn: 'root' })
export class DataService {
  private http = inject(HttpClient);
  private fb = inject(FirebaseService);

  private baseSongs = toSignal(
    this.http.get<{ songs: Song[] }>('assets/data/songs.json').pipe(map(r => r.songs)),
    { initialValue: [] as Song[] }
  );

  readonly toques = toSignal(
    this.http.get<{ toques: Toque[] }>('assets/data/toques.json').pipe(map(r => r.toques)),
    { initialValue: [] as Toque[] }
  );

  readonly videos = toSignal(
    this.http.get<{ videos: Video[] }>('assets/data/videos.json').pipe(map(r => r.videos)),
    { initialValue: [] as Video[] }
  );

  private overrides = signal<Map<string, SongOverride>>(new Map());
  private extraSongs = signal<Song[]>([]);

  readonly songs = computed(() => {
    const overrides = this.overrides();
    const merged: Song[] = this.baseSongs().map(song => {
      const ov = overrides.get(song.id);
      if (!ov || ov.deleted) return ov?.deleted ? null : this.withRenamedToques(song);
      return this.withRenamedToques({
        ...song,
        title: ov.title ?? song.title,
        toque: ov.toque ?? song.toque,
        // `mestre` was the old name for this field. Read it so songs saved before the
        // rename keep their attribution; nothing writes it any more.
        composer: (ov.composer ?? (ov as { mestre?: string }).mestre ?? song.composer) as string | null,
        preview: ov.preview ?? false,
        lyrics: ov.lyrics ?? song.lyrics,
        translation: ov.translation ?? song.translation,
        // The admin saves these three, so they have to be merged back or the edit
        // is silently discarded on render.
        notes: ov.notes ?? song.notes,
        notesEn: ov.notesEn ?? song.notesEn,
        refrao: ov.refrao ?? song.refrao,
        refraoTranslation: ov.refraoTranslation ?? song.refraoTranslation,
        parts: ov.parts ?? song.parts,
        audioLinks: {
          youtube: ov.youtube ?? song.audioLinks.youtube,
          spotify: ov.spotify ?? song.audioLinks.spotify,
        },
      });
    }).filter((s): s is Song => s !== null);

    const extraFiltered = this.extraSongs()
      .filter(s => !overrides.get(s.id)?.deleted)
      .map(s => this.withRenamedToques(this.withLegacyComposer(s)));
    return [...merged, ...extraFiltered];
  });

  /** Songs saved before "mestre" was folded into "composer" still carry the old key. */
  private withLegacyComposer(song: Song): Song {
    if (song.composer) return song;
    const legacy = (song as { mestre?: string | null }).mestre;
    return legacy ? { ...song, composer: legacy } : song;
  }

  /** Points a song at the current id for a toque that has been renamed. Songs saved
   *  under the old spelling live in Firestore, which this app only reads, so the
   *  correction has to happen here or those songs point at a toque that is gone. */
  private withRenamedToques(song: Song): Song {
    if (!song.toque?.some(id => id in RENAMED_TOQUES)) return song;
    const renamed = song.toque.map(id => RENAMED_TOQUES[id] ?? id);
    // A song tagged with both spellings would end up with the target twice.
    return { ...song, toque: [...new Set(renamed)] };
  }

  readonly songsLoaded = computed(() => this.baseSongs().length > 0);

  /** Who last saved each song in the admin, and when (only songs saved since this was added). */
  readonly songMeta = computed(() => {
    const meta = new Map<string, { by: string | null; at: string | null }>();
    for (const [id, ov] of this.overrides()) if (ov.updatedAt) meta.set(id, { by: ov.updatedBy ?? null, at: ov.updatedAt });
    for (const s of this.extraSongs()) if (s.updatedAt) meta.set(s.id, { by: s.updatedBy ?? null, at: s.updatedAt });
    return meta;
  });
  readonly extraSongIds = computed(() => new Set(this.extraSongs().map(s => s.id)));
  readonly songById = computed(() => new Map(this.songs().map(s => [s.id, s])));
  readonly toqueById = computed(() => new Map(this.toques().map(t => [t.id, t])));

  readonly songsByToque = computed(() => {
    const map = new Map<string, Song[]>();
    for (const song of this.songs()) {
      for (const toqueId of song.toque) {
        if (!map.has(toqueId)) map.set(toqueId, []);
        map.get(toqueId)!.push(song);
      }
    }
    return map;
  });

  /** A video belongs to one toque; this is the index that lets the toque page show it.
   *  The videos list stays the single source — nothing is duplicated, it is just read
   *  from the other side of the same link. */
  readonly videosByToque = computed(() => {
    const map = new Map<string, Video[]>();
    for (const video of this.videos()) {
      if (!video.toque) continue;
      if (!map.has(video.toque)) map.set(video.toque, []);
      map.get(video.toque)!.push(video);
    }
    return map;
  });

  readonly recentSongs = computed(() =>
    [...this.songs()]
      .sort((a, b) => b.dateAdded.localeCompare(a.dateAdded))
      .slice(0, 6)
  );

  private readonly onServer = isPlatformServer(inject(PLATFORM_ID));

  /** Set once Firestore has answered; a late snapshot fallback must not overwrite it. */
  private live = false;
  private livePatterns = false;

  /** Patterns saved in the admin, by toque id (Firestore "toque_patterns"). */
  private patternDocs = signal<Record<string, ToquePattern>>({});

  /** Each toque's berimbau pattern: the admin's if saved (an empty one removes it), else the built-in one. */
  readonly patterns = computed(() => {
    const merged: Record<string, Stroke[]> = { ...DEFAULT_PATTERNS };
    for (const [id, doc] of Object.entries(this.patternDocs())) {
      if (doc?.strokes?.length) merged[id] = doc.strokes; else delete merged[id];
    }
    return merged;
  });

  readonly patternMeta = computed(() => {
    const meta = new Map<string, { by: string | null; at: string | null }>();
    for (const [id, doc] of Object.entries(this.patternDocs())) if (doc?.updatedAt) meta.set(id, { by: doc.updatedBy ?? null, at: doc.updatedAt });
    return meta;
  });

  constructor() {
    const state = inject(TransferState);
    if (this.onServer) {
      // Prerendering: build from the snapshot and hand it to the page, so the browser
      // starts from exactly the data the HTML was built with.
      const snapshot = inject(SONG_SNAPSHOT, { optional: true });
      if (snapshot) {
        this.apply(fromSnapshot(snapshot));
        this.patternDocs.set(snapshot.patterns ?? {});
        state.set(SONG_SNAPSHOT_STATE, snapshot);
      }
      return;
    }
    const carried = state.get(SONG_SNAPSHOT_STATE, null);
    if (carried) {
      this.apply(fromSnapshot(carried));
      this.patternDocs.set(carried.patterns ?? {});
    } else if (!this.seedFromCache()) {
      // A page rendered in the browser on a first visit: nothing cached yet, so fetch
      // the build snapshot in case Firestore is slow or unreachable.
      this.http.get<SongSnapshot>(SONG_SNAPSHOT_URL).subscribe({
        next: s => {
          if (!this.live) this.apply(fromSnapshot(s));
          if (!this.livePatterns) this.patternDocs.set(s.patterns ?? {});
        },
        error: () => { /* Firestore or the bundled songs cover it */ },
      });
    }
    this.reconcile();
  }

  /** One small read decides the rest: if the live content version matches what our cached
   *  songs were saved under, reuse the cache and skip re-reading every song and pattern.
   *  Only when it differs (an admin edited) — or on a first visit — do the full read. */
  private async reconcile(): Promise<void> {
    let liveVersion: string | null = null;
    try { liveVersion = await this.fb.getContentVersion(); } catch { /* offline / not configured */ }
    const version = liveVersion ?? '0';

    let cachedVersion: string | null = null;
    try { cachedVersion = localStorage.getItem(VERSION_CACHE_KEY); } catch { /* storage blocked */ }

    if (cachedVersion === version && this.seedFromCache()) {
      // The cache is the live data; trust it and don't let a late snapshot overwrite it.
      this.live = true;
      this.livePatterns = true;
      return;
    }

    await Promise.all([this.refreshOverrides(), this.refreshPatterns()]);
    try { localStorage.setItem(VERSION_CACHE_KEY, version); } catch { /* best-effort */ }
  }

  /** Separate from the songs, so a problem reading patterns never holds the songs back. */
  async refreshPatterns(): Promise<void> {
    try {
      const docs = await this.fb.getToquePatterns();
      this.livePatterns = true;
      this.patternDocs.set(docs);
      try { localStorage.setItem(PATTERNS_CACHE_KEY, JSON.stringify(docs)); } catch { /* best-effort */ }
    } catch {
      // Not readable (rules not published yet, offline): keep the snapshot's patterns.
    }
  }

  private apply({ overrides, extra }: SongCollections): void {
    this.overrides.set(overrides);
    this.extraSongs.set(extra);
  }

  async refreshOverrides(): Promise<void> {
    try {
      const [overridesMap, extra] = await Promise.all([
        this.fb.getSongOverrides(),
        this.fb.getExtraSongs(),
      ]);
      this.live = true;
      this.apply({ overrides: overridesMap, extra });
      this.writeCache(overridesMap, extra);
    } catch {
      // Firebase not configured — app works with JSON-only data
    }
  }

  /** Prime the signals from the last cached server state so the first render is
   *  already correct. Firestore then reconciles a moment later. */
  private seedFromCache(): boolean {
    let seeded = false;
    try {
      const rawOverrides = localStorage.getItem(OVERRIDES_CACHE_KEY);
      if (rawOverrides) {
        this.overrides.set(new Map(JSON.parse(rawOverrides) as [string, SongOverride][]));
        seeded = true;
      }
      const rawPatterns = localStorage.getItem(PATTERNS_CACHE_KEY);
      if (rawPatterns) this.patternDocs.set(JSON.parse(rawPatterns) as Record<string, ToquePattern>);
      const rawExtra = localStorage.getItem(EXTRA_CACHE_KEY);
      if (rawExtra) {
        this.extraSongs.set(JSON.parse(rawExtra) as Song[]);
        seeded = true;
      }
    } catch {
      // no cache, corrupt cache, or storage unavailable — the refresh fills it in
    }
    return seeded;
  }

  private writeCache(overrides: Map<string, SongOverride>, extra: Song[]): void {
    try {
      localStorage.setItem(OVERRIDES_CACHE_KEY, JSON.stringify([...overrides.entries()]));
      localStorage.setItem(EXTRA_CACHE_KEY, JSON.stringify(extra));
    } catch {
      // storage full or unavailable — caching is best-effort
    }
  }
}
