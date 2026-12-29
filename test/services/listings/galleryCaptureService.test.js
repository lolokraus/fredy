/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The way of a gallery picture from the queue into the database, with only the download replaced. */
describe('galleryCaptureService', () => {
  let db;
  let service;
  let media;
  let watchList;
  let fetchListingPicture;
  let enqueuePreviewCapture;

  const url = (n) => `https://pics.test/${n}.jpg`;

  beforeEach(async () => {
    vi.resetModules();
    fetchListingPicture = vi.fn(async (link) => ({ buffer: Buffer.from(link), mimeType: 'image/jpeg', url: link }));
    enqueuePreviewCapture = vi.fn();
    vi.doMock('../../../lib/services/listings/listingPictures.js', () => ({
      fetchListingPicture,
      compressPreview: async (content, mimeType) => ({ content, mimeType }),
    }));
    vi.doMock('../../../lib/services/listings/previewCaptureQueue.js', () => ({ enqueuePreviewCapture }));
    const { addJobs, addUsers, createTestDb } = await import('../../helpers/testDb.js');
    db = await createTestDb();
    await addJobs('job-1');
    await addUsers('u1');
    media = await import('../../../lib/services/storage/listingMediaStorage.js');
    watchList = await import('../../../lib/services/storage/watchListStorage.js');
    service = await import('../../../lib/services/listings/galleryCaptureService.js');
    await db.execute(
      `INSERT INTO listings (id, hash, job_id, title, image_url) VALUES ('l1', 'h1', 'job-1', 'flat', ?)`,
      [url(0)],
    );
    await media.storeListingGallery('l1', [{ url: url(0) }, { url: url(1) }, { url: url(2) }], url(0));
  });

  it('stores every queued picture and serves its bytes', async () => {
    await media.queueListingPictures('l1');
    await service.captureDuePictures();

    const key = media.pictureKeyOf(url(1));
    expect(await media.getStoredPictureKeys('l1')).toEqual(new Set([key, media.pictureKeyOf(url(2))]));
    expect(await media.getStoredPicture('l1', key)).toEqual({ content: Buffer.from(url(1)), mimeType: 'image/jpeg' });
    expect(await media.getStoredPicture('l1', 'unknown')).toBeNull();
  });

  it('downloads a stored picture only once', async () => {
    await media.queueListingPictures('l1');
    await service.captureDuePictures();
    await media.queueListingPictures('l1');
    await service.captureDuePictures();
    expect(fetchListingPicture).toHaveBeenCalledTimes(2);
  });

  it('leaves listings alone that nobody queued', async () => {
    await service.captureDuePictures();
    expect(fetchListingPicture).not.toHaveBeenCalled();
  });

  it('queues all pictures of a listing put on the watch list, the first one included', async () => {
    await watchList.createWatch('l1', 'u1');
    await service.captureDuePictures();
    expect((await media.getStoredPictureKeys('l1')).size).toBe(2);
    expect(enqueuePreviewCapture).toHaveBeenCalledWith('l1', url(0));
  });

  it('waits a day after a failure and gives up after the third', async () => {
    fetchListingPicture.mockRejectedValue(new Error('HTTP 404'));
    await media.queueListingPictures('l1');
    await service.captureDuePictures();
    expect(fetchListingPicture).toHaveBeenCalledTimes(2);

    await service.captureDuePictures();
    expect(fetchListingPicture).toHaveBeenCalledTimes(2);

    const later = Date.now() + media.PICTURE_RETRY_AFTER_MS + 1000;
    const due = await media.getDuePictures(10, later);
    expect(due).toHaveLength(2);
    for (const { listingId, key } of due) {
      await media.markPictureFailed(listingId, key, later);
      await media.markPictureFailed(listingId, key, later);
    }
    expect(await media.getDuePictures(10, Number.MAX_SAFE_INTEGER)).toEqual([]);
  });
});
