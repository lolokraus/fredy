/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { nanoid } from 'nanoid';
import { fromJson } from '../../../../utils.js';
import { toListingImages } from '../../../../utils/listingImages.js';
import { encodeGallery, pictureKeyOf } from '../../listingMediaStorage.js';

/**
 * Days a viewed listing is kept.
 * @type {number}
 */
export const DEFAULT_VIEWED_RETENTION_DAYS = 30;

/**
 * Every picture of a listing as bytes, and the day a listing was last viewed.
 *
 * - `listing_picture`: one row per gallery picture that is to be kept. A row without `content` is
 *   still to be downloaded; `next_attempt_at` is NULL once it is stored or given up.
 * - `listings.viewed_at`: when the listing was last opened. Listings viewed before this migration
 *   count as viewed now, so their retention period starts with the upgrade.
 * - `listings.purged_at`: set once text and pictures were removed after the retention period.
 * - `listings.attributes`: the labelled facts of a detail page, JSON.
 *
 * The columns of 22 to 24 (`images`, `viewed`) exist on SQLite only and are moved over and dropped.
 * Pictures of existing listings are only queued for those on a watch list.
 *
 * @param {{ dialect: 'sqlite' | 'postgres', execute: Function, query: Function, get: Function }} tx
 */
export async function up(tx) {
  const postgres = tx.dialect === 'postgres';
  const integer = postgres ? 'BIGINT' : 'INTEGER';

  await tx.execute(`CREATE TABLE listing_picture
    (
      listing_id      TEXT NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
      picture_key     TEXT NOT NULL,
      url             TEXT NOT NULL,
      mime_type       TEXT,
      attempts        ${integer} NOT NULL DEFAULT 0,
      next_attempt_at ${integer},
      content         ${postgres ? 'BYTEA' : 'BLOB'},
      PRIMARY KEY (listing_id, picture_key)
    )`);
  await tx.execute(`CREATE INDEX idx_listing_picture_next_attempt ON listing_picture (next_attempt_at)`);
  await tx.execute(`ALTER TABLE listings ADD COLUMN viewed_at ${integer}`);
  await tx.execute(`ALTER TABLE listings ADD COLUMN purged_at ${integer}`);

  if (postgres) {
    await tx.execute(`ALTER TABLE listings ADD COLUMN attributes TEXT`);
  } else {
    await moveForkColumns(tx);
  }

  const setting = await tx.get(
    `SELECT 1 AS found FROM settings WHERE name = 'listingRetentionDays' AND user_id IS NULL`,
  );
  const params = { value: JSON.stringify(DEFAULT_VIEWED_RETENTION_DAYS) };
  if (setting != null) {
    await tx.execute(
      `UPDATE settings SET value = @value WHERE name = 'listingRetentionDays' AND user_id IS NULL`,
      params,
    );
  } else {
    await tx.execute(
      `INSERT INTO settings (id, create_date, user_id, name, value)
       VALUES (@id, @now, NULL, 'listingRetentionDays', @value)`,
      { ...params, id: nanoid(), now: Date.now() },
    );
  }
}

/**
 * @param {{ execute: Function, query: Function }} tx
 * @returns {Promise<void>}
 */
async function moveForkColumns(tx) {
  const now = Date.now();
  await tx.execute(`UPDATE listings SET viewed_at = @now WHERE viewed = 1`, { now });

  const rows = await tx.query(
    `SELECT l.id, l.images, EXISTS (SELECT 1 FROM watch_list w WHERE w.listing_id = l.id) AS watched
     FROM listings l
     WHERE l.images IS NOT NULL`,
  );
  for (const { id, images, watched } of rows) {
    const [first, ...gallery] = toListingImages(fromJson(images, []));
    if (first == null) continue;
    await tx.execute(`UPDATE listings SET image_url = @url WHERE id = @id`, { id, url: first.url });
    if (gallery.length === 0) continue;
    await tx.execute(
      `INSERT INTO listing_media (listing_id, gallery, created_at)
       VALUES (@id, @gallery, @now)
       ON CONFLICT(listing_id) DO UPDATE SET gallery = excluded.gallery`,
      { id, gallery: encodeGallery(gallery), now },
    );
    if (!watched) continue;
    for (const { url } of gallery) {
      await tx.execute(
        `INSERT INTO listing_picture (listing_id, picture_key, url, next_attempt_at)
         VALUES (@id, @key, @url, 0)`,
        { id, key: pictureKeyOf(url), url },
      );
    }
  }

  await tx.execute(`ALTER TABLE listings DROP COLUMN images`);
  await tx.execute(`ALTER TABLE listings DROP COLUMN viewed`);
}
