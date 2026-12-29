/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { addJobs, createTestDb } from '../helpers/testDb.js';
import * as media from '../../lib/services/storage/listingMediaStorage.js';
import { up } from '../../lib/services/storage/migrations/sql/67.full-size-pictures.js';

describe('migration 67 - full size pictures', () => {
  let db;
  const full = (n) => `https://cache.willhaben.at/mmo/1/${n}.jpg`;
  const small = 'https://cache.willhaben.at/mmo/1/1_hoved.jpg';

  beforeEach(async () => {
    db = await createTestDb();
    await addJobs('job-1');
  });

  const addListing = async (id, imageUrl, provider = 'willhaben') => {
    await db.execute(`INSERT INTO listings (id, hash, job_id, provider, image_url) VALUES (?, ?, 'job-1', ?, ?)`, [
      id,
      id,
      provider,
      imageUrl,
    ]);
    await media.storeListingGallery(id, [{ url: full(1) }, { url: full(2) }], imageUrl);
    await media.storeListingPreview(id, Buffer.from('small'), 'image/webp');
    await media.queueListingPictures(id);
  };
  const urlOf = async (id) => (await db.get('SELECT image_url AS url FROM listings WHERE id = ?', [id])).url;
  const galleryOf = async (id) => (await media.getListingGallery(id)).map((image) => image.url);

  it('makes the full picture the first one and keeps its stored bytes', async () => {
    await addListing('l1', small);
    await media.storePicture('l1', media.pictureKeyOf(full(1)), Buffer.from('full'), 'image/jpeg');
    await db.withTransaction(up);

    expect(await urlOf('l1')).toBe(full(1));
    expect(await galleryOf('l1')).toEqual([full(2)]);
    expect(await media.getListingPicture('l1')).toMatchObject({ content: Buffer.from('full'), mimeType: 'image/jpeg' });
    expect(await db.query('SELECT url FROM listing_picture')).toEqual([{ url: full(2) }]);
  });

  it('keeps the small copy where the full one is not stored', async () => {
    await addListing('l1', small);
    await db.withTransaction(up);
    expect(await urlOf('l1')).toBe(full(1));
    expect((await media.getListingPicture('l1')).content).toEqual(Buffer.from('small'));
  });

  it('leaves everything else alone', async () => {
    await addListing('good', full(1));
    await addListing('other', small, 'subito');
    await db.withTransaction(up);
    expect(await urlOf('good')).toBe(full(1));
    expect(await galleryOf('good')).toEqual([full(2)]);
    expect(await urlOf('other')).toBe(small);
  });

  it('asks for the pictures of Subito again, in full size', async () => {
    const at = (n, rule) => `https://images.sbito.it/images/${n}?rule=${rule}`;
    const [preview, big] = ['large-fixed-card-1x-auto', 'gallery-desktop-3x-auto'];
    await db.execute(
      `INSERT INTO listings (id, hash, job_id, provider, image_url) VALUES ('s', 's', 'job-1', 'subito', ?)`,
      [at(1, preview)],
    );
    await media.storeListingGallery('s', [{ url: at(1, preview) }, { url: at(2, preview) }], at(1, preview));
    await media.storeListingPreview('s', Buffer.from('small'), 'image/webp');
    await media.queueListingPictures('s');
    await media.storePicture('s', media.pictureKeyOf(at(2, preview)), Buffer.from('small'), 'image/webp');
    await db.withTransaction(up);

    expect(await urlOf('s')).toBe(at(1, big));
    expect(await galleryOf('s')).toEqual([at(2, big)]);
    expect((await media.getListingPicture('s')).content).toBeNull();
    expect(await media.getDuePictures(10)).toEqual([
      { listingId: 's', key: media.pictureKeyOf(at(2, big)), url: at(2, big) },
    ]);
  });
});
