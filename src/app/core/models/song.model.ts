export interface AudioLinks {
  youtube?: string;
  spotify?: string;
}

/** A stretch of the song's own video, in seconds, that listeners can loop. */
export interface PartTime {
  start: number;
  end: number;
}

export interface Song {
  id: string;
  title: string;
  toque: string[];
  composer: string | null;
  album: string | null;
  lyrics: string;
  translation: string | null;
  themes: string[];
  audioLinks: AudioLinks;
  notes: string | null;
  /** English version of the notes, written in the admin. */
  notesEn?: string | null;
  refrao?: string | null;
  refraoTranslation?: string | null;
  /** Loopable parts timed in the admin, keyed by lyric block (see songPartBlocks). */
  parts?: Record<string, PartTime> | null;
  dateAdded: string;
  preview?: boolean;
  /** Who last saved the song in the admin (a name typed on that device; the login is shared). */
  updatedBy?: string | null;
  /** When it was last saved in the admin, as an ISO timestamp. */
  updatedAt?: string | null;
}
