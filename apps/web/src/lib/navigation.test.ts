import { expect, it } from 'vitest'
import { appDestination } from './navigation'

it('retains local pages, budget filters, search terms and anchors', () => {
  for (const path of [
    '/app/budgets?view=project%3A123',
    '/app/search?q=birthday%20dinner',
    '/app/projects/123/notes#latest',
  ])
    expect(appDestination(path)).toBe(path)
})
it.each([
  'https://evil.test/app/messages',
  '//evil.test',
  '/\\evil.test',
  'javascript:alert(1)',
  '/app/../../outside',
  '/app/%2e%2e/outside',
  '/app/%5cevil',
  '/app/messages%0a',
  '/app/%',
  null,
  {},
])('rejects unsafe destination %s', (path) => {
  expect(appDestination(path)).toBeUndefined()
})

import { signInDestination, publicDestination } from './navigation'
it.each([
  '/events/123',
  '/marketplace/123',
  '/post/123',
  '/people/123',
  '/search?q=party',
  '/saved',
])('retains a public destination after sign-in: %s', (path) =>
  expect(signInDestination(path)).toBe(path),
)
it.each([
  '//evil.test',
  '/signin',
  '/onboarding',
  '/events/../../signin',
  '/events/%2e%2e/signin',
  '/\\evil.test',
  'https://evil.test',
  '/events/%0aevil',
])('rejects unsafe or looping public return: %s', (path) =>
  expect(signInDestination(path)).toBeUndefined(),
)
it('maps only known shareable legacy routes to public pages', () => {
  const id = '00000000-0000-0000-0000-000000000001'
  expect(publicDestination(`/app/messages/post/${id}`)).toBe(`/post/${id}`)
  expect(publicDestination(`/app/marketplace/listings/${id}`)).toBe(`/marketplace/${id}`)
  for (const path of [
    '/app/budgets',
    '/app/wallet',
    '/app/calendar',
    `/app/projects/${id}`,
    '/app/marketplace/sales',
  ])
    expect(publicDestination(path)).toBeUndefined()
})
