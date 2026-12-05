'use strict';

/**
 * @file campus-public-list.test.js
 * @description GET /api/campus/all as seen by an anonymous visitor or a
 *   non-global role (the public projection).
 *
 * The projection hid the manager's email, but the search still matched on it:
 * `?search=a@` answering "1 result" versus "0 results" is an oracle that rebuilds
 * every campus login email one character at a time. The public view also listed
 * archived campuses and published the manager's personal name.
 */
jest.mock('../../modules/account/session.repository', () => require('../helpers/session-token').repository);

const request = require('supertest');
const jwt = require('../helpers/session-token');
const app = require('../../app');
const Campus = require('../../modules/campus/campus.model');

const ACTOR = '507f1f77bcf86cd799439011';
const A = '507f1f77bcf86cd799439012';

let find;
let countDocuments;
let projection;

beforeEach(() => {
  jest.restoreAllMocks();
  projection = undefined;
  const query = {
    select(value) { projection = value; return query; },
    sort() { return query; },
    skip() { return query; },
    limit() { return query; },
    lean: async () => [],
  };
  find = jest.spyOn(Campus, 'find').mockReturnValue(query);
  countDocuments = jest.spyOn(Campus, 'countDocuments').mockResolvedValue(0);
});

const anonymous = (query) => request(app).get('/api/campus/all').query(query);
const as = (role, query) => request(app).get('/api/campus/all').query(query).auth(
  jwt.sign({ id: role === 'CAMPUS_MANAGER' ? A : ACTOR, role, ...(role === 'CAMPUS_MANAGER' ? { campusId: A } : {}) },
    process.env.JWT_SECRET, { issuer: 'school-management-app' }),
  { type: 'bearer' },
);

const searchedPaths = (filter) => (filter.$or ?? []).flatMap(Object.keys).sort();

describe('public projection', () => {
  test.each([
    ['anonymous', () => anonymous({ search: 'a@' })],
    ['CAMPUS_MANAGER', () => as('CAMPUS_MANAGER', { search: 'a@' })],
  ])('%s search can only match the campus name', async (_label, call) => {
    expect((await call()).status).toBe(200);
    expect(searchedPaths(find.mock.calls[0][0])).toEqual(['campus_name']);
    expect(searchedPaths(countDocuments.mock.calls[0][0])).toEqual(['campus_name']);
  });

  test('an archived or inactive campus is never listed, whatever the query asks', async () => {
    await anonymous({ status: 'archived' });
    expect(find.mock.calls[0][0].status).toBe('active');
    expect(countDocuments.mock.calls[0][0].status).toBe('active');
  });

  test('no personal or contact field is projected', async () => {
    await anonymous({});
    for (const field of ['manager_name', 'manager_phone', 'email', 'password', 'entitlement', 'commissionConfig']) {
      expect(projection).not.toMatch(new RegExp(`(^|\\s)${field}(\\s|$)`));
    }
    expect(projection).toMatch(/campus_name/);
  });
});

describe('privileged view', () => {
  test.each(['ADMIN', 'DIRECTOR'])('%s keeps the full search and its own status filter', async (role) => {
    await as(role, { search: 'manager', status: 'archived' });
    const filter = find.mock.calls[0][0];
    expect(searchedPaths(filter)).toEqual(['campus_name', 'campus_number', 'email', 'manager_name']);
    expect(filter.status).toBe('archived');
    expect(projection).toBe('-password');
  });
});
