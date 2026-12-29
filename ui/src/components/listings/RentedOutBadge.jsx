/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { isRentedOut } from '../../services/listings/rentedOut.js';
import { useTranslation } from '../../services/i18n/i18n.jsx';
import './RentedOutBadge.less';

/**
 * Says that a flat for sale comes with a tenant, which is usually why it is cheap.
 *
 * @param {Object} props
 * @param {Object} props.listing A row as the listings API returns it.
 * @returns {React.ReactElement|null}
 */
export default function RentedOutBadge({ listing }) {
  const t = useTranslation();
  if (!isRentedOut(listing)) return null;
  return <span className="rentedOutBadge">{t('listings.rentedOut')}</span>;
}

RentedOutBadge.displayName = 'RentedOutBadge';
