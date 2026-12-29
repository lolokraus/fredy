/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { useSelector } from '../services/state/store.js';

/**
 * Which parts of a listing the user switched off under Settings, Listing details.
 *
 * @returns {(section: string) => boolean} Whether a section is hidden.
 */
export function useHiddenSections() {
  const hidden = useSelector((state) => state.userSettings.settings?.hidden_detail_sections);
  return (section) => Array.isArray(hidden) && hidden.includes(section);
}
