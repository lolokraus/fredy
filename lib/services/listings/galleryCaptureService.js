/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { mapLimit } from '../../utils.js';
import logger from '../logger.js';
import { compressPreview, fetchListingPicture } from './listingPictures.js';
import { enqueuePreviewCapture } from './previewCaptureQueue.js';
import {
  getDuePictures,
  getWatchedListingsWithoutPreview,
  markPictureFailed,
  storePicture,
} from '../storage/listingMediaStorage.js';

/**
 * Downloads the gallery pictures that are waiting in `listing_picture`.
 *
 * The queue is the table itself, so a restart in the middle of a run loses nothing.
 */

/** Longest edge of a stored gallery picture, in pixels. The full-screen viewer shows them. */
export const GALLERY_MAX_EDGE = 1600;

/** Downloads running at the same time. */
const CONCURRENCY = 2;

/** Pictures read from the queue at once. */
const BATCH_SIZE = 20;

/** @type {Promise<void>|null} */
let running = null;

/**
 * Work through every picture that is due. A call during a run joins that run. Never throws.
 *
 * @returns {Promise<void>}
 */
export function captureDuePictures() {
  running ??= drain()
    .catch((error) => logger.warn('Keeping listing pictures failed', error))
    .finally(() => {
      running = null;
    });
  return running;
}

/**
 * @returns {Promise<void>}
 */
async function drain() {
  for (const { id, imageUrl } of await getWatchedListingsWithoutPreview()) {
    enqueuePreviewCapture(id, imageUrl);
  }

  for (;;) {
    const due = await getDuePictures(BATCH_SIZE);
    if (due.length === 0) return;
    const results = await mapLimit(due, CONCURRENCY, capture);
    const broken = results.find((result) => result instanceof Error);
    if (broken) throw broken;
  }
}

/**
 * Download, shrink and store one picture. A failed download is recorded and tried again later.
 *
 * @param {{listingId: string, key: string, url: string}} picture
 * @returns {Promise<void>}
 */
async function capture({ listingId, key, url }) {
  try {
    const { buffer, mimeType } = await fetchListingPicture(url);
    const picture = await compressPreview(buffer, mimeType, { maxEdge: GALLERY_MAX_EDGE });
    await storePicture(listingId, key, picture.content, picture.mimeType);
  } catch (error) {
    logger.debug(`Could not keep a gallery picture of listing ${listingId}: ${error.message}`);
    await markPictureFailed(listingId, key);
  }
}
