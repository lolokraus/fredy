/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { decodeGallery, encodeGallery, pictureKeyOf } from '../../listingMediaStorage.js';

const SUBITO_PREVIEW = 'rule=large-fixed-card-1x-auto';
const SUBITO_FULL = 'rule=gallery-desktop-3x-auto';

/**
 * Pictures that were kept as small previews become the full ones.
 *
 * @param {{ execute: Function, query: Function, get: Function }} tx
 */
export async function up(tx) {
  await useFullWillhabenPicture(tx);
  await useFullSubitoPictures(tx);
}

/**
 * Subito's pictures were asked for as cropped 300x200 previews. Their addresses now name the full
 * size, and what is stored of them is downloaded again: the gallery from the queue, the first
 * picture when it is next looked at.
 *
 * @param {{ execute: Function, query: Function }} tx
 */
async function useFullSubitoPictures(tx) {
  const toFull = (url) => url.replace(SUBITO_PREVIEW, SUBITO_FULL);
  const rows = await tx.query(
    `SELECT l.id, l.image_url AS "imageUrl", m.gallery
     FROM listings l
            LEFT JOIN listing_media m ON m.listing_id = l.id
     WHERE l.provider = 'subito'
       AND l.image_url LIKE @preview`,
    { preview: `%${SUBITO_PREVIEW}` },
  );
  for (const { id, imageUrl, gallery } of rows) {
    const images = decodeGallery(gallery).map((image) => ({ ...image, url: toFull(image.url) }));
    await tx.execute(`UPDATE listings SET image_url = @url WHERE id = @id`, { id, url: toFull(imageUrl) });
    await tx.execute(
      `UPDATE listing_media
       SET gallery = @gallery, preview = NULL, preview_mime = NULL, preview_failed_at = NULL
       WHERE listing_id = @id`,
      { id, gallery: images.length > 0 ? encodeGallery(images) : null },
    );
    const queued = await tx.query(`SELECT url FROM listing_picture WHERE listing_id = @id`, { id });
    await tx.execute(`DELETE FROM listing_picture WHERE listing_id = @id`, { id });
    for (const { url } of queued) {
      await tx.execute(
        `INSERT INTO listing_picture (listing_id, picture_key, url, next_attempt_at) VALUES (@id, @key, @url, 0)`,
        { id, key: pictureKeyOf(toFull(url)), url: toFull(url) },
      );
    }
  }
}

/**
 * willhaben names a small preview (`..._hoved.jpg`) as an advert's first picture, and the gallery
 * holds the same picture in full size, so listings showed it twice. The full one becomes the first
 * picture and leaves the gallery; where its bytes are kept already, they replace the preview's.
 *
 * @param {{ execute: Function, query: Function, get: Function }} tx
 */
async function useFullWillhabenPicture(tx) {
  const rows = await tx.query(
    `SELECT l.id, l.image_url AS "imageUrl", m.gallery
     FROM listings l
            JOIN listing_media m ON m.listing_id = l.id
     WHERE l.provider = 'willhaben'
       AND l.image_url LIKE '%\\_hoved.%' ESCAPE '\\'
       AND m.gallery IS NOT NULL`,
  );
  for (const { id, imageUrl, gallery } of rows) {
    const url = imageUrl.replace('_hoved.', '.');
    const images = decodeGallery(gallery);
    if (!images.some((image) => image.url === url)) continue;
    const rest = images.filter((image) => image.url !== url);

    await tx.execute(`UPDATE listings SET image_url = @url WHERE id = @id`, { id, url });
    await tx.execute(`UPDATE listing_media SET gallery = @gallery WHERE listing_id = @id`, {
      id,
      gallery: rest.length > 0 ? encodeGallery(rest) : null,
    });
    const key = pictureKeyOf(url);
    const full = await tx.get(
      `SELECT content, mime_type AS "mimeType"
       FROM listing_picture
       WHERE listing_id = @id AND picture_key = @key AND mime_type IS NOT NULL`,
      { id, key },
    );
    if (full != null) {
      await tx.execute(
        `UPDATE listing_media
         SET preview = @content, preview_mime = @mimeType, preview_failed_at = NULL
         WHERE listing_id = @id`,
        { id, content: full.content, mimeType: full.mimeType },
      );
    }
    await tx.execute(`DELETE FROM listing_picture WHERE listing_id = @id AND picture_key = @key`, { id, key });
  }
}
