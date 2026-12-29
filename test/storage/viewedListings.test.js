/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { vi, describe, it, expect, beforeEach } from 'vitest';

/**
 * The purge removes text and pictures without anybody asking, and that cannot be undone. Pinned here
 * is what it may touch: only viewed listings, only after the period, never one somebody kept.
 */
describe('viewed listings', () => {
  let db;
  let storage;
  let media;
  let removeEntry;

  const DAY = 24 * 60 * 60 * 1000;
  const NOW = 1_800_000_000_000;

  beforeEach(async () => {
    vi.resetModules();
    const { addJobs, addUsers, createTestDb } = await import('../helpers/testDb.js');
    db = await createTestDb();
    await addJobs('job-1');
    await addUsers('u1');
    removeEntry = vi.fn();
    vi.doMock('../../lib/services/similarity-check/similarityCache.js', () => ({ removeEntry }));
    storage = await import('../../lib/services/storage/listingsStorage.js');
    media = await import('../../lib/services/storage/listingMediaStorage.js');
  });

  const addListing = async (id, { viewedAt = null, isActive = 1, deleted = 0, notes = null, status = null } = {}) =>
    await db.execute(
      `INSERT INTO listings (id, hash, job_id, provider, title, description, image_url, price, is_active,
                             manually_deleted, viewed_at, notes, status, created_at)
       VALUES (?, ?, 'job-1', 'willhaben', 'flat', 'long text', 'https://pics.test/0.jpg', 1000, ?, ?, ?, ?, ?, ?)`,
      [id, `hash-${id}`, isActive, deleted, viewedAt, notes, status, NOW],
    );
  const watch = async (id) =>
    await db.execute(`INSERT INTO watch_list (id, listing_id, user_id) VALUES (?, ?, 'u1')`, [`w-${id}`, id]);
  const purge = async (retentionDays = 30) => await storage.purgeViewedListings({ retentionDays, now: NOW });
  const purgedIds = async () =>
    (await db.query(`SELECT id FROM listings WHERE purged_at IS NOT NULL ORDER BY id`)).map((row) => row.id);

  it('purges exactly on the boundary and not a millisecond before', async () => {
    await addListing('due', { viewedAt: NOW - 30 * DAY });
    await addListing('one-ms-short', { viewedAt: NOW - 30 * DAY + 1 });
    expect((await purge()).changes).toBe(1);
    expect(await purgedIds()).toEqual(['due']);
  });

  it('keeps a listing nobody viewed, also when it has been offline for long', async () => {
    await addListing('offline', { isActive: 0 });
    await db.execute(`UPDATE listings SET inactive_since = ?`, [NOW - 400 * DAY]);
    await purge();
    expect(await purgedIds()).toEqual([]);
  });

  it('keeps what somebody watches, annotated, decided on or attached documents to', async () => {
    const viewedAt = NOW - 400 * DAY;
    await addListing('watched', { viewedAt });
    await watch('watched');
    await addListing('noted', { viewedAt, notes: 'call them' });
    await addListing('decided', { viewedAt, status: '{"status":"applied"}' });
    await addListing('documented', { viewedAt });
    await db.execute(
      `INSERT INTO listing_attachments (id, listing_id, filename, mime_type, size, content, created_at)
       VALUES ('a', 'documented', 'expose.pdf', 'application/pdf', 8, ?, ?)`,
      [Buffer.from('%PDF-1.7'), NOW],
    );
    expect((await purge()).changes).toBe(0);
  });

  it('purges a listing once it left the watch list', async () => {
    await addListing('was-watched', { viewedAt: NOW - 40 * DAY });
    await watch('was-watched');
    await purge();
    expect(await purgedIds()).toEqual([]);
    await db.execute(`DELETE FROM watch_list`);
    await purge();
    expect(await purgedIds()).toEqual(['was-watched']);
  });

  it('counts from the last view, not from the first', async () => {
    await addListing('again', { viewedAt: NOW - 40 * DAY });
    await storage.markListingViewed('again', NOW - DAY);
    expect((await purge()).changes).toBe(0);
  });

  it('does nothing at zero days', async () => {
    await addListing('old', { viewedAt: NOW - 400 * DAY });
    expect((await purge(0)).changes).toBe(0);
    expect((await storage.purgeViewedListings({ retentionDays: undefined, now: NOW })).changes).toBe(0);
  });

  it('removes text and pictures but remembers the hash, so the advert is not found again', async () => {
    await addListing('gone', { viewedAt: NOW - 40 * DAY });
    await media.storeListingGallery('gone', [{ url: 'https://pics.test/1.jpg' }], 'https://pics.test/0.jpg');
    await media.storeListingPreview('gone', Buffer.from('x'), 'image/webp');
    await media.queueListingPictures('gone');
    await purge();

    const row = await db.get(`SELECT description, image_url, attributes, manually_deleted FROM listings`);
    expect(row).toEqual({ description: null, image_url: null, attributes: null, manually_deleted: 1 });
    expect(await db.query(`SELECT listing_id FROM listing_media`)).toEqual([]);
    expect(await db.query(`SELECT listing_id FROM listing_picture`)).toEqual([]);
    expect(await storage.getKnownListingHashesForJobAndProvider('job-1', 'willhaben')).toEqual(['hash-gone']);
    expect(removeEntry).toHaveBeenCalledTimes(1);
  });

  it('shows a purged listing neither in the list nor among the hidden ones', async () => {
    await addListing('gone', { viewedAt: NOW - 40 * DAY });
    await addListing('hidden', { deleted: 1 });
    await purge();
    const ids = async (hiddenOnly) =>
      (await storage.queryListings({ isAdmin: true, hiddenOnly })).result.map((row) => row.id);
    expect(await ids(false)).toEqual([]);
    expect(await ids(true)).toEqual(['hidden']);
  });

  it('does not purge a restored listing again right away', async () => {
    await addListing('back', { viewedAt: NOW - 40 * DAY });
    await purge();
    await storage.restoreListingsById(['back']);
    expect((await purge()).changes).toBe(0);
  });

  it('filters by viewed and unviewed', async () => {
    await addListing('seen', { viewedAt: NOW });
    await addListing('new');
    const ids = async (viewedFilter) =>
      (await storage.queryListings({ isAdmin: true, viewedFilter })).result.map((row) => row.id).sort();
    expect(await ids(true)).toEqual(['seen']);
    expect(await ids(false)).toEqual(['new']);
    expect(await ids(null)).toEqual(['new', 'seen']);
  });

  it('limits the list and its providers to several jobs', async () => {
    const { addJobs } = await import('../helpers/testDb.js');
    await addJobs('job-2', 'job-3');
    for (const id of ['one', 'two', 'three']) await addListing(id);
    await db.execute(`UPDATE listings SET job_id = 'job-2', provider = 'subito' WHERE id = 'two'`);
    await db.execute(`UPDATE listings SET job_id = 'job-3' WHERE id = 'three'`);
    const ids = async (jobIdFilter) =>
      (await storage.queryListings({ isAdmin: true, jobIdFilter })).result.map((row) => row.id).sort();
    expect(await ids(['job-1', 'job-2'])).toEqual(['one', 'two']);
    expect(await ids('job-3')).toEqual(['three']);
    expect(await ids(null)).toHaveLength(3);
    expect(await storage.getAvailableProviders({ isAdmin: true, jobId: ['job-1', 'job-3'] })).toEqual(['willhaben']);
  });
});
