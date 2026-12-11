/**
 * Structured types for Spock release blog posts (/changelog and /changelog/v0.16).
 */
export interface ReleaseStat {
  readonly value: string;
  readonly label: string;
  readonly note?: string;
}

export interface ReleaseLink {
  readonly label: string;
  readonly href: string;
}

export type PostBlock =
  | { readonly kind: 'p'; readonly text: string }
  | { readonly kind: 'bullets'; readonly items: readonly string[] }
  | {
      readonly kind: 'code';
      readonly lang: 'spock' | 'rust' | 'ts' | 'terminal';
      readonly caption?: string;
      readonly code: string;
    }
  | {
      readonly kind: 'table';
      readonly caption?: string;
      readonly headers: readonly string[];
      readonly rows: readonly (readonly string[])[];
      readonly numericCols?: readonly number[];
    }
  | { readonly kind: 'callout'; readonly title: string; readonly text: string }
  | { readonly kind: 'links'; readonly items: readonly ReleaseLink[] };

export interface PostSection {
  readonly id: string;
  readonly navLabel: string;
  readonly heading: string;
  readonly blocks: readonly PostBlock[];
}

export interface ReleasePost {
  /** URL slug, e.g. 'v0.16' -> /changelog/v0.16 */
  readonly slug: string;
  /** Full semver without leading 'v', e.g. '0.16.0' */
  readonly version: string;
  /** Git tag, e.g. 'v0.16.0' */
  readonly tag: string;
  /** Previous git tag for diff links, if any */
  readonly prevTag?: string;
  /** ISO date YYYY-MM-DD */
  readonly date: string;
  /** Short editorial title */
  readonly title: string;
  /** One-paragraph BLUF shown on the post hero and in meta descriptions */
  readonly bluf: string;
  /** Shorter summary shown on the /changelog index */
  readonly excerpt: string;
  /** Short highlight pills shown on the /changelog index */
  readonly highlights: readonly string[];
  readonly badge?: string;
  readonly readingMinutes: number;
  readonly stats?: readonly ReleaseStat[];
  readonly sections: readonly PostSection[];
  readonly upgrade?: readonly { readonly label: string; readonly command: string }[];
}
