/*
 * Copyright (c) 2026 by Christian Kellner.
 * Licensed under Apache-2.0 with Commons Clause and Attribution/Naming Clause
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Fastify from 'fastify';

const saved = [];
vi.mock('../../lib/services/storage/settingsStorage.js', () => ({
  getSettings: async () => ({}),
  getUserSettings: async () => ({}),
  upsertSettings: async (settings, userId) => saved.push({ settings, userId }),
}));
vi.mock('../../lib/api/security.js', () => ({ isAdmin: () => false }));

const { default: userSettingsPlugin } = await import('../../lib/api/routes/userSettingsRoute.js');

describe('POST /api/user/settings/hidden-detail-sections', () => {
  let app;

  beforeAll(async () => {
    app = Fastify();
    app.addHook('onRequest', async (request) => {
      request.session = { currentUser: 'alice' };
    });
    await app.register(userSettingsPlugin, { prefix: '/api/user/settings' });
  });
  afterAll(() => app.close());

  const post = async (hidden_detail_sections) =>
    (
      await app.inject({
        method: 'POST',
        url: '/api/user/settings/hidden-detail-sections',
        payload: { hidden_detail_sections },
      })
    ).statusCode;

  it('stores known sections for the user', async () => {
    expect(await post(['finance', 'transit'])).toBe(200);
    expect(await post(['travelTime', 'lagecheck', 'status', 'application', 'workspace', 'market', 'scam'])).toBe(200);
    expect(saved[0]).toEqual({ settings: { hidden_detail_sections: ['finance', 'transit'] }, userId: 'alice' });
  });

  it('refuses anything else', async () => {
    expect(await post(['description'])).toBe(400);
    expect(await post('finance')).toBe(400);
    expect(saved).toHaveLength(2);
  });
});
