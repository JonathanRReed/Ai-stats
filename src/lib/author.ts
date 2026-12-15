// Use the Person ID on Jonathan's profile. The tools have their own URLs.
export const AUTHOR_ID = 'https://jonathanrreed.com/about/#person';

export const AUTHOR_SAME_AS = [
  'https://github.com/JonathanRReed',
  'https://www.linkedin.com/in/jonathanrreed0/',
  'https://www.raycast.com/JonathanRReed',
];

export const AUTHOR_PERSON = {
  '@type': 'Person',
  '@id': AUTHOR_ID,
  name: 'Jonathan R. Reed',
  alternateName: 'Jonathan Reed',
  url: 'https://jonathanrreed.com/about/',
  sameAs: AUTHOR_SAME_AS,
} as const;

/** Reference form for use inside other nodes of the same graph. */
export const AUTHOR_REF = { '@id': AUTHOR_ID } as const;
