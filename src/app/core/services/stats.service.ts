import { Injectable, PLATFORM_ID, inject, isDevMode } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FirebaseService } from './firebase.service';

export type StatKind = 'play' | 'view' | 'toque';

/**
 * Counts plays and song-page views for the admin's Listeners stats. Fire and forget: a
 * failed count never reaches the visitor. Skipped in development and for admins, so
 * testing and editing don't inflate the numbers.
 */
@Injectable({ providedIn: 'root' })
export class StatsService {
  private fb = inject(FirebaseService);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private viewed = new Set<string>();

  count(kind: StatKind, id: string): void {
    if (!this.browser || isDevMode()) return;
    void this.send(`${kind}_${id}`);
  }

  /** A song page counts once per visit, however often it is reopened. */
  view(songId: string): void {
    if (this.viewed.has(songId)) return;
    this.viewed.add(songId);
    this.count('view', songId);
  }

  private async send(counter: string): Promise<void> {
    try {
      await this.fb.waitForAuthReady();
      if (this.fb.currentUser() && await this.fb.ensureAdminChecked()) return;
      await this.fb.bumpStat(counter);
    } catch {
      // offline, or a counter the rules refuse: the stats just miss this one
    }
  }
}
