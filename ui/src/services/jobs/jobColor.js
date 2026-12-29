/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

/** How many job colours the themes define (`--f-job-1` and up). */
export const JOB_COLOR_COUNT = 6;

/**
 * The colour number of a job, by its place in the job list, so that the first jobs of an account
 * never share one.
 *
 * @param {string|null|undefined} jobId
 * @param {{id: string}[]|null|undefined} jobs
 * @returns {number} 1 to {@link JOB_COLOR_COUNT}.
 */
export function jobColorOf(jobId, jobs) {
  const ids = (jobs ?? []).map((job) => job.id).sort();
  return (Math.max(0, ids.indexOf(jobId)) % JOB_COLOR_COUNT) + 1;
}
