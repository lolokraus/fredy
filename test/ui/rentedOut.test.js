/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { describe, expect, it } from 'vitest';
import { isRentedOut } from '../../ui/src/services/listings/rentedOut.js';

describe('isRentedOut', () => {
  const buy = (description) => isRentedOut({ dealType: 'buy', title: 'Wohnung', description });

  it.each([
    'Die Wohnung ist unbefristet vermietet.',
    'befristet vermietet bis 2028',
    'Vermietete 3-Zimmer-Wohnung in Ottakring',
    'Das Objekt ist derzeit vermietet',
    'Die Wohnung ist seit Jahren gut vermietet',
  ])('recognises "%s"', (text) => expect(buy(text)).toBe(true));

  it.each([
    'Eine Garage kann vermietet werden',
    'Ideal zum Vermieten oder Selbstbewohnen',
    'Die Wohnung wird bestandsfrei übergeben',
    null,
  ])('leaves "%s" alone', (text) => expect(buy(text)).toBe(false));

  it('says nothing about a rental', () => {
    expect(isRentedOut({ dealType: 'rent', title: 'unbefristet vermietet' })).toBe(false);
    expect(isRentedOut(null)).toBe(false);
  });
});
