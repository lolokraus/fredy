/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

/** Wordings of an advert that sells a flat together with its tenant. */
const RENTED_OUT = [
  /befristete?\s+(vermietet|mietvertr|mietverh)/i,
  /(derzeit|zurzeit|zur Zeit|aktuell|momentan|bereits|gut|langfristig|bestehend)\s+vermietet/i,
  /vermietete[rsn]?\s+([\p{L}\d.,²-]+\s+){0,3}([\p{L}\d-]*wohnung|wohnungseigentum|objekt|altbau)/iu,
  /wohnung\s+ist\s+([\p{L}]+\s+){0,3}vermietet/iu,
  /auf\s+\d+\s+jahre\s+vermietet/i,
  /bestandsfrei\s+ab\s+20\d\d/i,
];

/**
 * Whether a flat for sale is offered with a tenant in it, read from title and text.
 *
 * @param {{dealType?: string, title?: string|null, description?: string|null}|null|undefined} listing
 * @returns {boolean} Always false for a rental.
 */
export function isRentedOut(listing) {
  if (listing?.dealType !== 'buy') return false;
  const text = `${listing.title ?? ''}\n${listing.description ?? ''}`;
  return RENTED_OUT.some((pattern) => pattern.test(text));
}
