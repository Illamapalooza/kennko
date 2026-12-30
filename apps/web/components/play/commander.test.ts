import { expect, test } from 'vitest'
import { browserMarker, commanderAction } from './commander'

test('start with an empty table or only away players, join online players, resume your own reservation', () => {
  const marker = browserMarker('first', 'room')
  const other = browserMarker('second', 'room')
  const table = { id: 'room', open: true, free: 5, online: 0, markers: [marker] }
  expect(commanderAction(undefined, null)).toBe('Start table')
  expect(commanderAction(table, other)).toBe('Start table')
  expect(commanderAction({ ...table, online: 1 }, other)).toBe('Join table')
  expect(commanderAction(table, browserMarker('first', 'room'))).toBe('Resume table')
  expect(commanderAction({ ...table, online: 2, open: false }, marker)).toBe('Resume table')
  expect(commanderAction({ ...table, markers: [] }, marker)).toBe('Start table')
  expect(browserMarker('first', 'new-room')).not.toBe(marker)
})
