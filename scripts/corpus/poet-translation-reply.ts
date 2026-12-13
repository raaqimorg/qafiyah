export type SourcePoet = {
  readonly slug: string;
  readonly name: string;
  readonly nickname: string;
  readonly era: string;
  readonly death_ce: number | null;
};

type TranslatedPoet = {
  readonly slug: string;
  readonly name: string;
  readonly nickname: string | null;
};

export type PoetReply = {
  readonly poets: readonly TranslatedPoet[];
  readonly problems: readonly string[];
};

const ALLOWED = /^[A-Za-z][A-Za-z0-9 ',.-]*$/;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(
      text
        .trim()
        .replace(/^```[a-z]*\n?/, '')
        .replace(/\n?```$/, '')
    );
  } catch {
    return null;
  }
}

function field(record: Readonly<Record<string, unknown>>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value.trim().replaceAll(';', ',').replaceAll(/\s+/g, ' ') : '';
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function parsePoetReply(sources: readonly SourcePoet[], text: string): PoetReply {
  const reply = parseJson(text);
  if (!isRecord(reply) || !Array.isArray(reply['poets']))
    return { poets: [], problems: ['the reply is not the expected JSON object'] };
  const bySlug = new Map(
    reply['poets'].filter(isRecord).map((poet) => [field(poet, 'slug'), poet] as const)
  );
  const problems: string[] = [];
  const poets = sources.flatMap((source) => {
    const poet = bySlug.get(source.slug);
    if (poet === undefined) {
      problems.push(`${source.slug} is missing`);
      return [];
    }
    const name = capitalized(field(poet, 'name'));
    if (!ALLOWED.test(name)) {
      problems.push(`${source.slug} has the name "${name}"`);
      return [];
    }
    const nickname = capitalized(field(poet, 'nickname'));
    const wanted = source.nickname.trim() !== '' && nickname !== '' && nickname !== name;
    if (wanted && !ALLOWED.test(nickname))
      problems.push(`${source.slug} has the nickname "${nickname}", kept without it`);
    return [
      { slug: source.slug, name, nickname: wanted && ALLOWED.test(nickname) ? nickname : null },
    ];
  });
  return { poets, problems };
}
