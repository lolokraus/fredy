/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

/**
 * willhaben, Austria's largest marketplace and by some distance its largest property portal.
 *
 * The search page is a Next.js application, so every result is already in the document as JSON
 * inside `__NEXT_DATA__`. That is read instead of the rendered markup: the JSON carries the figures
 * as numbers, the description in full, and the coordinates, none of which survive into the cards.
 * It also means no headless browser - a plain request is enough.
 *
 * Each advert holds its data as a flat `attributes` list of name/value pairs rather than as
 * fields, which is why {@link readAttributes} exists.
 */

import * as cheerio from 'cheerio';
import { buildHash, isOneOf } from '../utils.js';
import checkIfListingIsActive, { readAdRedirect } from '../services/listings/listingActiveTester.js';
import { extractNumber } from '../utils/extract-number.js';
import { factsText } from '../utils/factsText.js';
import { toListingImages } from '../utils/listingImages.js';
import { readNextData } from '../utils/priceExtractors.js';
import logger from '../services/logger.js';
import { publicationDate } from '../utils/publicationDate.js';
import { queryPageUrl } from '../utils/pageUrl.js';
/** @import { ListingImage, ParsedListing } from '../types/listing.js' */
/** @import { ProviderConfig } from '../types/providerConfig.js' */

const BASE_URL = 'https://www.willhaben.at/';

/** Where willhaben serves the images named by an advert's `MMO` attribute. */
const IMAGE_CDN = 'https://cache.willhaben.at/mmo/';

/**
 * A browser's user agent. willhaben serves the same document either way, but a request without one
 * is answered more slowly and is the obvious thing to rate limit first.
 */
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/**
 * willhaben's ad type for a Neubauprojekt - a development's landing page rather than a flat.
 *
 * Those adverts carry no living area and no room count of their own, their price is the cheapest
 * unit's, and their link opens the project instead of something rentable. The units are separate
 * adverts that appear in the same result list, so dropping the project loses nothing.
 */
const PROJECT_AD_TYPE_ID = 16;

const REQUEST_HEADERS = { 'User-Agent': USER_AGENT, 'Accept-Language': 'de-AT,de;q=0.9' };

// Ordered, labeled set of structured detail attributes shown separately from the
// free-text description. `code` is the Willhaben attribute name; `unit` appends a
// suffix, `euro` formats a raw number as currency, `list` joins all values,
// `skipZero` drops "0" values.
const ATTRIBUTE_FIELDS = [
  { code: 'PROPERTY_TYPE', label: 'Objekttyp' },
  { code: 'OWNAGETYPE', label: 'Besitzform' },
  { code: 'NO_OF_ROOMS', label: 'Zimmer' },
  { code: 'ESTATE_SIZE/LIVING_AREA', label: 'Wohnfläche', unit: 'm²' },
  { code: 'FLOOR', label: 'Stock' },
  { code: 'BUILDING_TYPE', label: 'Bautyp' },
  { code: 'BUILDING_CONDITION', label: 'Zustand' },
  { code: 'FLOOR_SURFACE', label: 'Böden' },
  { code: 'HEATING', label: 'Heizung' },
  { code: 'ESTATE_PREFERENCE', label: 'Ausstattung', list: true },
  { code: 'AVAILABLE_DATE', label: 'Verfügbar ab' },
  { code: 'DURATION/HASTERMLIMIT', label: 'Befristung' },
  { code: 'DURATION/TERMLIMITTEXT', label: 'Befristung (Jahre)' },
  { code: 'PRICE/SQUARE_METER_FOR_DISPLAY_WITH_UNIT', label: 'Preis pro m²' },
  { code: 'ADDITIONAL_COST/FEE', label: 'Betriebskosten' },
  { code: 'ADDITIONAL_COST/DEPOSIT', label: 'Kaution', euro: true },
  { code: 'RENTAL_PRICE/FURNITURE_COST', label: 'Möblierungskosten', euro: true, skipZero: true },
  { code: 'RENTAL_PRICE/PRICE_DESCRIPTION', label: 'Preisdetails' },
  { code: 'ENERGY_HWB', label: 'Energiekennwert (HWB)', unit: 'kWh/m²a' },
  { code: 'ENERGY_FGEE', label: 'fGEE' },
];

const euroFormatter = new Intl.NumberFormat('de-DE');

/**
 * Pull the Next.js payload out of a willhaben search page.
 *
 * @param {string} html
 * @returns {Object[]} The adverts, or an empty array when the page carried none.
 */
function readAdverts(html) {
  const payload = cheerio.load(html)('#__NEXT_DATA__').first().text();
  if (!payload) {
    logger.error('willhaben returned a page without __NEXT_DATA__. The search URL may be wrong.');
    return [];
  }

  try {
    const data = JSON.parse(payload);
    return data?.props?.pageProps?.searchResult?.advertSummaryList?.advertSummary ?? [];
  } catch (error) {
    logger.error('Could not parse willhaben __NEXT_DATA__.', error?.message || error);
    return [];
  }
}

/**
 * Flatten one advert's `attributes` list into a plain object.
 *
 * Every value arrives as an array, even the ones that can only ever hold a single entry, so the
 * first element is taken throughout.
 *
 * @param {Object} advert
 * @returns {Object.<string, string>}
 */
function readAttributes(advert) {
  const attributes = advert?.attributes?.attribute ?? [];
  return Object.fromEntries(attributes.map((entry) => [entry.name, entry.values?.[0]]));
}

/**
 * @param {string} url The job's search URL, with the sort parameter already appended.
 * @returns {Promise<Object[]>}
 */
async function getListings(url) {
  const response = await fetch(url, {
    headers: REQUEST_HEADERS,
  });

  if (!response.ok) {
    logger.error(`Error fetching data from willhaben: ${response.status} ${response.statusText}`);
    return [];
  }

  return readAdverts(await response.text())
    .filter((advert) => advert?.adTypeId !== PROJECT_AD_TYPE_ID)
    .map((advert) => {
      const attributes = readAttributes(advert);
      return {
        id: attributes.ADID ?? String(advert.id ?? ''),
        title: attributes.HEADING ?? advert.description,
        // SEO_URL is relative to /iad/, not to the site root.
        link: attributes.SEO_URL ? `${BASE_URL}iad/${attributes.SEO_URL}` : null,
        price: attributes.PRICE,
        // The living area is the one to filter on. `ESTATE_SIZE` also counts the balcony for some
        // categories, so it is only a fallback for adverts that leave the living area out.
        size: attributes['ESTATE_SIZE/LIVING_AREA'] ?? attributes.ESTATE_SIZE,
        rooms: attributes.NUMBER_OF_ROOMS,
        street: attributes.ADDRESS,
        coordinates: attributes.COORDINATES,
        postcode: attributes.POSTCODE,
        location: attributes.LOCATION,
        description: attributes.BODY_DYN,
        publishedAt: publicationDate(Number(attributes.PUBLISHED)),
        image: attributes.MMO,
        images: galleryOf(advert),
        attributes: buildAttributes(advert),
      };
    });
}

/**
 * Vienna's numbered districts, as willhaben writes them into `LOCATION`: "03. Bezirk".
 *
 * Dropped rather than kept, because Nominatim cannot resolve them. "1030 Wien, 03. Bezirk,
 * Landstraße" comes back empty; the same address without that one segment resolves to the street.
 * The postcode already carries the district anyway - the 3rd is exactly 1030.
 */
const VIENNA_DISTRICT = /^\d+\.\s*bezirk$/i;

/**
 * Build the address the geocoder is given.
 *
 * `LOCATION` reads "Wien, 03. Bezirk, Landstraße" - a district and a quarter. The street is a field
 * of its own and only present where the advertiser published it.
 *
 * @param {Object} o
 * @returns {string|null}
 */
function buildAddress(o) {
  const segments = String(o.location ?? '')
    .split(',')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && !VIENNA_DISTRICT.test(segment));

  const postcode = o.postcode == null ? '' : String(o.postcode).trim();
  const place = segments.join(', ');
  const city = [postcode, place].filter((part) => part.length > 0).join(' ');
  const street = String(o.street ?? '').trim();
  const address = [street, city].filter((part) => part.length > 0).join(', ');

  return address.length > 0 ? address : null;
}

/**
 * A figure willhaben publishes as `0` when the advertiser never filled it in.
 *
 * `NUMBER_OF_ROOMS` is `0` on exactly those adverts, and willhaben's own cards leave the "Zimmer"
 * teaser off for them rather than claiming a flat with no rooms. Read as a number it would be a
 * value no spec filter can do anything sensible with, so it reads as unknown here too.
 *
 * @param {string|undefined} value
 * @returns {number|null}
 */
function optionalFigure(value) {
  const figure = extractNumber(value);
  return figure === 0 ? null : figure;
}

/**
 * The image an advert's `MMO` attribute names.
 *
 * willhaben used to write a path relative to its image CDN there ("6/212/764/6836_102303313_hoved.jpg")
 * and now writes the whole URL. Prefixing the CDN unconditionally doubled it on the new form, so the
 * value is resolved against the CDN instead: a relative path lands under it, an absolute URL stays
 * as it is.
 *
 * @param {string|undefined} mmo
 * @returns {string|null}
 */
function imageUrl(mmo) {
  if (typeof mmo !== 'string' || mmo.trim().length === 0) return null;
  try {
    return new URL(mmo.trim(), IMAGE_CDN).href;
  } catch {
    return null;
  }
}

/**
 * The position willhaben publishes as "48.1812,16.3285".
 *
 * @param {string|undefined} value
 * @returns {{latitude?: number, longitude?: number}} Empty when there is none, which leaves the
 *   listing to the geocoder.
 */
function positionOf(value) {
  const [latitude, longitude] = String(value ?? '')
    .split(',')
    .map(Number.parseFloat);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : {};
}

/**
 * The pictures of an advert in full size. The search result carries the first few, the detail page
 * all of them.
 *
 * @param {Object} advert
 * @returns {ListingImage[]}
 */
function galleryOf(advert) {
  const images = advert?.advertImageList?.advertImage ?? [];
  return toListingImages(images.map((image) => image?.referenceImageUrl ?? image?.mainImageUrl));
}

/**
 * willhaben's text fields hold small HTML fragments; this is their plain text.
 *
 * @param {string|undefined} html
 * @returns {string}
 */
function plainText(html) {
  if (!html) return '';
  const withBreaks = html.replace(/<\s*br\s*\/?>|<\/\s*(p|li)\s*>/gi, '\n');
  return cheerio
    .load(withBreaks)
    .text()
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The advert's own words: the description, then the sections on location and everything else.
 *
 * @param {Object.<string, string>} attributes
 * @returns {string}
 */
function buildDescription(attributes) {
  const location = plainText(attributes['GENERAL_TEXT_ADVERT/Lage']);
  const other = plainText(attributes['GENERAL_TEXT_ADVERT/Sonstiges']);
  return [plainText(attributes.DESCRIPTION), location && `Lage:\n${location}`, other && `Sonstiges:\n${other}`]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * @param {string} raw A plain number, or a text that is returned unchanged.
 * @returns {string}
 */
function formatEuro(raw) {
  const amount = Number(raw);
  return Number.isNaN(amount) ? raw : `€ ${euroFormatter.format(amount)}`;
}

/**
 * The labelled facts of a detail page, in the order of {@link ATTRIBUTE_FIELDS}, and the advertiser.
 *
 * @param {Object} advert
 * @returns {{label: string, value: string}[]}
 */
function buildAttributes(advert) {
  const facts = [];
  for (const field of ATTRIBUTE_FIELDS) {
    const found = advert?.attributes?.attribute?.find((entry) => entry.name === field.code);
    const values = (found?.values ?? []).map((value) => plainText(String(value))).filter(Boolean);
    if (values.length === 0 || (field.skipZero && Number(values[0]) === 0)) continue;
    let value = field.list ? values.join(', ') : values[0];
    if (field.euro) value = formatEuro(value);
    if (field.unit) value = `${value} ${field.unit}`;
    facts.push({ label: field.label, value });
  }

  const contact = (advert?.advertContactDetails?.contactDetail ?? []).find((entry) => entry.id === 'contactName');
  const name = (contact?.contactDetailField?.[0]?.value ?? '').trim();
  if (name) {
    const isPrivate = readAttributes(advert).ISPRIVATE === '1';
    facts.push({ label: 'Anbieter', value: isPrivate ? `${name} (privat)` : name });
  }
  return facts;
}

/**
 * Read the detail page: the full text, every picture and the labelled facts. Without an answer the
 * listing is returned as it was.
 *
 * @param {ParsedListing} listing
 * @returns {Promise<ParsedListing>}
 */
async function fetchDetails(listing) {
  if (!listing.link) return listing;
  try {
    const response = await fetch(listing.link, { headers: REQUEST_HEADERS });
    if (!response.ok) {
      logger.warn(`willhaben answered ${response.status} for the details of '${listing.link}'.`);
      return listing;
    }
    const advert = readNextData(await response.text())?.props?.pageProps?.advertDetails;
    if (!advert) return listing;

    const images = galleryOf(advert);
    return {
      ...listing,
      description: buildDescription(readAttributes(advert)) || listing.description,
      images: images.length > 0 ? images : listing.images,
      attributes: buildAttributes(advert),
    };
  } catch (error) {
    logger.warn(`Could not read the willhaben details of '${listing.link}'.`, error?.message || error);
    return listing;
  }
}

/**
 * @param {any} o
 * @returns {ParsedListing}
 */
function normalize(o) {
  return {
    id: buildHash(o.id, o.price),
    title: o.title,
    link: o.link,
    price: extractNumber(o.price),
    size: optionalFigure(o.size),
    rooms: optionalFigure(o.rooms),
    address: buildAddress(o),
    description: o.description,
    publishedAt: publicationDate(o.publishedAt),
    // The gallery's first picture is the same one in full size, `MMO` only names a small preview.
    image: o.images?.[0]?.url ?? imageUrl(o.image),
    images: o.images ?? [],
    attributes: o.attributes ?? [],
    ...positionOf(o.coordinates),
  };
}

/**
 * @param {ParsedListing} o
 * @param {string[]} appliedBlackList
 * @returns {boolean}
 */
function applyBlacklist(o, appliedBlackList) {
  const titleNotBlacklisted = !isOneOf(o.title, appliedBlackList);
  const descNotBlacklisted = !isOneOf(o.description, appliedBlackList);
  const factsNotBlacklisted = !isOneOf(factsText(o.attributes), appliedBlackList);
  return o.title != null && titleNotBlacklisted && descNotBlacklisted && factsNotBlacklisted;
}

const readRedirect = readAdRedirect({
  adId: (url) => /-(\d+)\/?$/.exec(url.pathname)?.[1],
  isGone: (url) => url.searchParams.has('fromExpiredAdId'),
});

/**
 * Whether an ad is still online. An expired ad redirects to a search in its district that names the ad
 * in `fromExpiredAdId`; an older one answers 404. Checked live on 2026-12-22.
 *
 * @param {string} link
 * @returns {Promise<number>} See {@link checkIfListingIsActive}.
 */
function activityProbe(link) {
  return checkIfListingIsActive(link, null, readRedirect);
}

/** @type {ProviderConfig} */
const config = {
  url: null,
  requiredFieldNames: ['id', 'title', 'link', 'price', 'size', 'rooms', 'address'],
  // The results come from __NEXT_DATA__ rather than the markup, so there is nothing to crawl.
  crawlContainer: null,
  crawlFields: {},
  // willhaben already sorts newest first by default; sending it explicitly means a pasted URL that
  // carries a different sort still gets the order the pipeline expects.
  sortByDateParam: 'sort=1',
  // `page=N`, 30 adverts a page, still newest first on later pages. A page past the last one holds
  // no adverts. Checked live on 2026-11-22.
  pageUrl: queryPageUrl('page'),
  // Unverified: willhaben was unreachable when the other portals' parameters were recorded, so
  // nobody has seen a filtered search URL of theirs. Null reports no band rather than a guessed
  // one; fill this in once a real URL can be looked at.
  priceRangeParams: null,
  getListings,
  normalize,
  fetchDetails,
  detailFetchDelayMs: 1000,
  detailFetchJitterMs: 1000,
  needsBrowser: false,
  activityProbe,
};

export const metaInformation = {
  countries: ['at'],
  name: 'willhaben',
  baseUrl: BASE_URL,
  id: 'willhaben',
};

/**
 * Build a run-scoped provider configuration.
 *
 * @param {{url: string, enabled?: boolean}} sourceConfig
 * @param {string[]} [blacklist]
 * @returns {ProviderConfig}
 */
export const createConfig = (sourceConfig, blacklist = []) => ({
  ...config,
  enabled: sourceConfig.enabled,
  url: sourceConfig.url,
  filter: (listing) => applyBlacklist(listing, blacklist ?? []),
});

export { config };
