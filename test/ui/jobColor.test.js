/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { describe, expect, it } from 'vitest';
import { JOB_COLOR_COUNT, jobColorOf } from '../../ui/src/services/jobs/jobColor.js';

describe('jobColorOf', () => {
  const jobs = ['d', 'a', 'c', 'b'].map((id) => ({ id }));

  it('gives every job its own colour, whatever order the list comes in', () => {
    const colors = jobs.map(({ id }) => jobColorOf(id, jobs));
    expect(new Set(colors).size).toBe(4);
    expect(jobColorOf('c', [...jobs].reverse())).toBe(jobColorOf('c', jobs));
  });

  it('starts over after the last colour and survives an unknown job', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `j${i}` }));
    for (const { id } of many) {
      expect(jobColorOf(id, many)).toBeGreaterThanOrEqual(1);
      expect(jobColorOf(id, many)).toBeLessThanOrEqual(JOB_COLOR_COUNT);
    }
    expect(jobColorOf('gone', jobs)).toBe(1);
    expect(jobColorOf('x', null)).toBe(1);
  });
});
