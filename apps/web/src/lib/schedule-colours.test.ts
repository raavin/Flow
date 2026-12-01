import { expect, it } from 'vitest'
import { readableEventText, scheduleColour } from './schedule-colours'

function contrast(a: string, b: string) {
  function luminance(hex: string) {
    const channels = hex.slice(1).match(/../g)!.map((x) => parseInt(x, 16) / 255)
    return channels.map((x) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
      .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0)
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}
it('gives the same project the same colour across item types, sorting and filtering', () => {
  const items = [
    { projectId: 'party', itemId: 'task' },
    { projectId: 'party', itemId: 'milestone' },
    { projectId: 'business', itemId: 'event' },
    { itemId: 'personal-event' },
  ]
  const before = new Map(items.map((item) => [item.itemId, scheduleColour(item)]))
  for (const item of items.reverse().slice(1)) expect(scheduleColour(item)).toEqual(before.get(item.itemId))
  expect(before.get('task')).toEqual(before.get('milestone'))
})
it('honours explicit colours and safely falls back for malformed colours', () => {
  expect(scheduleColour({ projectId: 'party', itemId: 'event', colour: '#123' }).background).toBe('#112233')
  const automatic = scheduleColour({ projectId: 'party', itemId: 'event' })
  for (const colour of ['red', 'url(https://example.org)', '#ff000080', '#xyz'])
    expect(scheduleColour({ projectId: 'party', itemId: 'event', colour })).toEqual(automatic)
})
it('provides readable text for every generated palette colour', () => {
  for (let i = 0; i < 100; i++) {
    const paint = scheduleColour({ projectId: String(i), itemId: 'task' })
    expect(contrast(paint.background, paint.foreground)).toBeGreaterThanOrEqual(4.5)
  }
})
it('chooses readable text across the full shorthand RGB colour space', () => {
  for (let i = 0; i < 4096; i++) {
    const short = i.toString(16).padStart(3, '0')
    const hex = '#' + [...short].map((x) => x + x).join('')
    expect(contrast(hex, readableEventText('#' + short))).toBeGreaterThanOrEqual(4.5)
  }
})
