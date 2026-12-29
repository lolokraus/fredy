/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { useSelector } from '../../services/state/store.js';
import { jobColorOf } from '../../services/jobs/jobColor.js';
import './JobTag.less';

/**
 * Which search a listing came from: the name of the job beside its colour. Renders nothing for an
 * account with a single job, where it would say the same on every listing.
 *
 * @param {Object} props
 * @param {Object} props.listing A row as the listings API returns it.
 * @returns {React.ReactElement|null}
 */
export default function JobTag({ listing }) {
  const jobs = useSelector((state) => state.jobsData.jobs);
  if (!listing.job_name || !(jobs?.length > 1)) return null;
  return (
    <span className={`jobTag jobColor--${jobColorOf(listing.job_id, jobs)}`} title={listing.job_name}>
      {listing.job_name}
    </span>
  );
}

JobTag.displayName = 'JobTag';
