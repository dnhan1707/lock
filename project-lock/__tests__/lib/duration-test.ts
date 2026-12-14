import { lastedLabel } from '@/lib/duration';

it.each([
  [0, 'Less than a day'],
  [1, '1 day'],
  [13, '13 days'],
  [14, '2 weeks'],
  [59, '8 weeks'],
  [60, '1 month'],
  [130, '4 months'],
  [365, '1 year'],
  [430, '1 year 2 months'],
  [800, '2 years 2 months'],
])('%i days → %s', (days, label) => {
  expect(lastedLabel(days)).toBe(label);
});
