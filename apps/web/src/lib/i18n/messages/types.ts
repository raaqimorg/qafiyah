type TermSection = 'meters' | 'rhymes' | 'themes' | 'collections';

export type Messages = {
  readonly siteName: string;
  readonly tagline: string;
  readonly homeDescription: string;
  readonly skipToContent: string;
  readonly arabicSite: string;
  readonly sections: {
    readonly poems: string;
    readonly poets: string;
    readonly feelings: string;
    readonly words: string;
  } & Readonly<Record<TermSection, string>>;
  readonly sectionDescriptions: {
    readonly poets: string;
    readonly feelings: string;
    readonly words: string;
  } & Readonly<Record<TermSection, string>>;
  readonly labels: {
    readonly era: string;
    readonly meter: string;
    readonly theme: string;
    readonly rhyme: string;
    readonly poemType: string;
    readonly allEras: string;
  };
  readonly poem: {
    readonly readOriginal: string;
    readonly originalTitle: string;
    readonly translatedBy: (name: string) => string;
    readonly machineTranslated: string;
    readonly source: (source: string) => string;
    readonly excerpt: (shown: number, total: number) => string;
    readonly description: (title: string, poet: string, opening: string) => string;
    readonly by: (poet: string) => string;
  };
  readonly poet: {
    readonly originalName: string;
    readonly poemsHeading: (poet: string) => string;
    readonly description: (poet: string, poems: number) => string;
    readonly readOriginal: string;
    readonly machineTranslatedBio: string;
  };
  readonly term: {
    readonly poemsHeading: (term: string) => string;
    readonly description: (term: string, section: string, poems: number) => string;
    readonly originalName: string;
  };
  readonly feeling: {
    readonly versesHeading: (feeling: string) => string;
    readonly description: (feeling: string, verses: number) => string;
  };
  readonly word: {
    readonly heading: (ending: string) => string;
    readonly description: (ending: string, words: number) => string;
    readonly shorter: string;
    readonly longer: string;
    readonly word: string;
    readonly meaning: string;
    readonly uses: string;
  };
  readonly formatNumber: (value: number) => string;
  readonly counts: {
    readonly poems: (count: number) => string;
    readonly verses: (count: number) => string;
    readonly words: (count: number) => string;
  };
  readonly paging: {
    readonly previous: string;
    readonly next: string;
  };
};
