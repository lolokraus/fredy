/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { useTranslation } from '../../../services/i18n/i18n.jsx';
import './ListingOrigin.less';

/**
 * The labelled facts the portal printed on the detail page, in the portal's own words.
 *
 * @param {Object} props
 * @param {{label: string, value: string}[]} [props.attributes]
 * @returns {React.ReactElement|null}
 */
export default function ListingAttributes({ attributes }) {
  const t = useTranslation();
  if (!Array.isArray(attributes) || attributes.length === 0) return null;

  return (
    <section className="listing-card listing-origin">
      <h2 className="listing-card__label">{t('listing.detail.attributesTitle')}</h2>
      <dl className="listing-origin__list">
        {attributes.map(({ label, value }) => (
          <div key={label} className="listing-origin__row">
            <dt className="listing-origin__label">{label}</dt>
            <dd className="listing-origin__value">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

ListingAttributes.displayName = 'ListingAttributes';
