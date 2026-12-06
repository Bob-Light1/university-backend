'use strict';

/**
 * @file value-window.test.js
 * @description Rolling windows of the "value delivered" report: hour-aligned,
 *   adjacent, half-open — a record on the boundary is counted exactly once.
 */

const { buildWindows, inWindow, countInWindows, DAY_MS } = require('../../shared/utils/value-window');

describe('buildWindows', () => {
  const now = new Date('2026-12-04T10:47:31.250Z');

  test('the current window ends at the start of the current UTC hour', () => {
    const { current } = buildWindows(30, now);
    expect(current.to.toISOString()).toBe('2026-12-04T10:00:00.000Z');
    expect(current.to - current.from).toBe(30 * DAY_MS);
  });

  test('two requests in the same hour measure the same interval', () => {
    const a = buildWindows(90, new Date('2026-12-04T10:00:00.000Z'));
    const b = buildWindows(90, new Date('2026-12-04T10:59:59.999Z'));
    expect(b).toEqual(a);
  });

  test('the previous window has the same length and ends where the current one starts', () => {
    const { current, previous } = buildWindows(365, now);
    expect(previous.to).toEqual(current.from);
    expect(previous.to - previous.from).toBe(365 * DAY_MS);
  });

  test.each([0, -1, 1.5, '30', null])('refuses %p days', (days) => {
    expect(() => buildWindows(days, now)).toThrow(/positive integer/);
  });

  test('the windows are frozen', () => {
    expect(Object.isFrozen(buildWindows(30, now).current)).toBe(true);
  });
});

describe('countInWindows', () => {
  test('counts each window with a half-open range on the given field, keeping the filter', async () => {
    const windows = buildWindows(30, new Date('2026-12-04T10:00:00.000Z'));
    const Model = { countDocuments: jest.fn().mockResolvedValueOnce(7).mockResolvedValueOnce(3) };
    await expect(countInWindows(Model, { schoolCampus: 'A', isDeleted: false }, 'paidAt', windows))
      .resolves.toEqual({ value: 7, previous: 3 });
    expect(Model.countDocuments).toHaveBeenNthCalledWith(1, { schoolCampus: 'A', isDeleted: false, paidAt: inWindow(windows.current) });
    expect(Model.countDocuments).toHaveBeenNthCalledWith(2, { schoolCampus: 'A', isDeleted: false, paidAt: inWindow(windows.previous) });
  });

  test('a record exactly on the boundary belongs to the current window only', () => {
    const { current, previous } = buildWindows(30, new Date('2026-12-04T10:00:00.000Z'));
    const boundary = current.from;
    const contains = (range, date) => date >= range.$gte && date < range.$lt;
    expect(contains(inWindow(current), boundary)).toBe(true);
    expect(contains(inWindow(previous), boundary)).toBe(false);
  });
});
