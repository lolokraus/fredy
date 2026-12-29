/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

/**
 * The labelled facts of a listing as text, one `label: value` per line, so that a job's blacklist can
 * name a fact: `"Stock: 0"` drops ground floor flats without touching an advert that only mentions
 * the ground floor.
 *
 * @param {{label: string, value: string}[]|null|undefined} attributes
 * @returns {string}
 */
export const factsText = (attributes) => (attributes ?? []).map(({ label, value }) => `${label}: ${value}`).join('\n');
