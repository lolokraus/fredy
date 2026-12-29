/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { describe, it, expect, afterEach } from 'vitest';
import path from 'path';
import Database from 'better-sqlite3';
import { createFacade } from '../../lib/services/storage/db.js';
import { createSqliteDriver } from '../../lib/services/storage/drivers/sqliteDriver.js';
import { listMigrationFiles, runMigrations } from '../../lib/services/storage/migrations/migrate.js';
import { decodeGallery } from '../../lib/services/storage/listingMediaStorage.js';

/**
 * The upgrade of a database that ran the fork's own migrations 22 to 24 before upstream had its own.
 */
describe('migration 66 - saved pictures and viewed_at', () => {
  let facade;

  afterEach(async () => await facade.close());

  const FORK_FILES = ['22.add-listing-images.js', '23.add-listing-viewed.js', '24.add-listing-attributes.js'];

  /** A database as the fork left it: migrations up to 21 plus the fork's three. */
  async function forkDatabase() {
    const handle = new Database(':memory:');
    handle.pragma('foreign_keys = ON');
    facade = createFacade();
    await facade.useDriver(createSqliteDriver({ handle }));
    const old = listMigrationFiles().filter((m) => m.id <= 21 || FORK_FILES.includes(path.basename(m.path)));
    await runMigrations({ facade, files: old });
    await facade.execute(`INSERT INTO users (id, username, password) VALUES ('u', 'u', 'x')`);
    await facade.execute(`INSERT INTO jobs (id, user_id, provider) VALUES ('j', 'u', '[]')`);
    return handle;
  }

  const pictures = ['https://pics.test/0.jpg', 'https://pics.test/1.jpg', 'https://pics.test/2.jpg'];

  const addListing = async (id, { viewed = 0, images = pictures } = {}) =>
    await facade.execute(
      `INSERT INTO listings (id, hash, job_id, provider, title, image_url, images, viewed, attributes, created_at, is_active)
       VALUES (?, ?, 'j', 'willhaben', 'flat', 'https://pics.test/0_hoved.jpg', ?, ?, '[{"label":"Stock","value":"3"}]', 1, 1)`,
      [id, id, images && JSON.stringify(images), viewed],
    );

  it('carries pictures, viewed state and facts over', async () => {
    await forkDatabase();
    await addListing('seen', { viewed: 1 });
    await addListing('new');
    await addListing('bare', { images: null });
    const before = Date.now();
    await runMigrations({ facade });

    const rows = await facade.query(`SELECT id, image_url, viewed_at, attributes FROM listings ORDER BY id`);
    expect(rows.map((row) => [row.id, row.image_url])).toEqual([
      ['bare', 'https://pics.test/0_hoved.jpg'],
      ['new', 'https://pics.test/0.jpg'],
      ['seen', 'https://pics.test/0.jpg'],
    ]);
    expect(rows[1].viewed_at).toBeNull();
    expect(rows[2].viewed_at).toBeGreaterThanOrEqual(before);
    expect(rows[2].attributes).toBe('[{"label":"Stock","value":"3"}]');

    const media = await facade.get(`SELECT gallery FROM listing_media WHERE listing_id = 'new'`);
    expect(decodeGallery(media.gallery).map((image) => image.url)).toEqual(pictures.slice(1));
  });

  it('queues the pictures of watched listings only', async () => {
    await forkDatabase();
    await addListing('watched');
    await addListing('other');
    await facade.execute(`INSERT INTO watch_list (id, listing_id, user_id) VALUES ('w', 'watched', 'u')`);
    await runMigrations({ facade });

    expect(await facade.query(`SELECT listing_id, url FROM listing_picture ORDER BY url`)).toEqual([
      { listing_id: 'watched', url: pictures[1] },
      { listing_id: 'watched', url: pictures[2] },
    ]);
  });

  it('starts with 30 days, on the upgrade as on a fresh install', async () => {
    const days = async () =>
      (await facade.get(`SELECT value FROM settings WHERE name = 'listingRetentionDays' AND user_id IS NULL`)).value;
    await forkDatabase();
    await runMigrations({ facade });
    expect(Number(await days())).toBe(30);
    await facade.close();

    facade = createFacade();
    await facade.useDriver(createSqliteDriver({ file: ':memory:' }));
    await runMigrations({ facade });
    expect(Number(await days())).toBe(30);
  });
});
