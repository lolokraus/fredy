/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { jobColorOf } from '../../services/jobs/jobColor.js';
import { toggleJob } from '../../services/listings/listingFilters.js';
import { useTranslation } from '../../services/i18n/i18n.jsx';
import './JobSwitch.less';

/**
 * Switches the listings between searches: all of them, one, or several together. Renders nothing for
 * an account with a single job.
 *
 * @param {Object} props
 * @param {{id: string, name: string}[]} [props.jobs]
 * @param {string[]|null} props.selected Ids of the jobs shown, null for all.
 * @param {(selected: string[]|null) => void} props.onChange
 * @returns {React.ReactElement|null}
 */
export default function JobSwitch({ jobs, selected, onChange }) {
  const t = useTranslation();
  if (!(jobs?.length > 1)) return null;
  const button = (key, on, onClick, className, label) => (
    <button
      type="button"
      key={key}
      className={`jobSwitch__item${className}${on ? ' jobSwitch__item--on' : ''}`}
      aria-pressed={on}
      onClick={onClick}
    >
      {label}
    </button>
  );

  return (
    <div className="jobSwitch" role="group" aria-label={t('listings.jobSwitch')}>
      {button('all', selected == null, () => onChange(null), '', t('listings.filterAll'))}
      {jobs.map((job) =>
        button(
          job.id,
          selected?.includes(job.id) === true,
          () => onChange(toggleJob(selected, job.id)),
          ` jobSwitch__item--job jobColor--${jobColorOf(job.id, jobs)}`,
          job.name,
        ),
      )}
    </div>
  );
}

JobSwitch.displayName = 'JobSwitch';
