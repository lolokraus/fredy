/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import cron from 'node-cron';
import { skipInMaintenance } from '../storage/migration/maintenance.js';
import { captureDuePictures } from '../listings/galleryCaptureService.js';

/**
 * Every ten minutes. Picks up pictures queued by the watch list and downloads that failed before.
 * @type {string}
 */
const GALLERY_CAPTURE_CRON = '*/10 * * * *';

/**
 * Start the download of waiting pictures in the background and schedule the next runs.
 *
 * @returns {void}
 */
export function initGalleryCaptureCron() {
  captureDuePictures();
  cron.schedule(GALLERY_CAPTURE_CRON, skipInMaintenance(captureDuePictures));
}
