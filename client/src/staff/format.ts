/** Two letters for an avatar, from a name or, failing that, an email address. */
export const initialsOf = (name: string) =>
  name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'U';

/** First name, for greetings. */
export const firstNameOf = (name: string | null | undefined, email?: string) =>
  (name || '').trim().split(/\s+/)[0] || (email || '').split('@')[0] || '';
