// What decides how tall the panels are. The desktop's page knows it and leaves it for the dock, which finds the spots for
// new ones, and for its own next start, so that nothing jumps when the first readings come.
import { usual, type Contents } from './place';

const KEY = 'desk contents';

export function remembered(): Contents {
  try {
    return { ...usual, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return usual;
  }
}

export const remember = (contents: Contents) => localStorage.setItem(KEY, JSON.stringify(contents));
