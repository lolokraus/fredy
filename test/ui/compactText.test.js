/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { describe, expect, it } from 'vitest';
import { compactText } from '../../ui/src/services/listings/compactText.js';

describe('compactText', () => {
  it('leaves one blank line where the portal left several', () => {
    expect(compactText('\n\nMakler\n \n\t\n\nLage\r\n\r\n\r\nGesund  \n')).toBe('Makler\n\nLage\n\nGesund');
  });

  it('keeps single line breaks and paragraphs as they are', () => {
    expect(compactText('eins\nzwei\n\ndrei')).toBe('eins\nzwei\n\ndrei');
    expect(compactText(null)).toBe('');
  });

  it('puts the points of a list under each other', () => {
    expect(compactText('Räume:\n\n+ Bad\n\n+ Küche\n\n\n+ WC\n\nLage')).toBe('Räume:\n\n+ Bad\n+ Küche\n+ WC\n\nLage');
  });

  it('leaves out lines that only repeat a fact shown beside the text', () => {
    const facts = [{ label: 'Etage', value: '3' }];
    expect(compactText('Etage: 3\nSchöne Wohnung, Etage: 3\nEtage: 4', facts)).toBe(
      'Schöne Wohnung, Etage: 3\nEtage: 4',
    );
  });
});
