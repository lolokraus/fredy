/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

/** A line that is a point of a list. */
const POINT = /^[+*•·–-]\s/;

/**
 * An advert's text without the space portals waste in it: at most one blank line in a row, none
 * between the points of a list, and no line that only repeats a fact shown beside the text.
 *
 * @param {string|null|undefined} text
 * @param {{label: string, value: string}[]|null} [facts] The facts shown beside it.
 * @returns {string}
 */
export function compactText(text, facts) {
  const shown = new Set((facts ?? []).map(({ label, value }) => `${label}: ${value}`));
  const lines = (text ?? '')
    .split(/\r\n?|\n/)
    .map((line) => line.trimEnd())
    .filter((line) => !shown.has(line.trim()));
  const kept = [];
  lines.forEach((line, index) => {
    if (line === '') {
      const next = lines.slice(index).find((other) => other !== '');
      const previous = kept.at(-1);
      if (!previous || next == null || (POINT.test(previous) && POINT.test(next))) return;
    }
    kept.push(line);
  });
  return kept.join('\n');
}
