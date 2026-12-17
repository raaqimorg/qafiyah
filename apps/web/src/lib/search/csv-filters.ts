export function splitCsvSlugs(value: string | readonly string[]): readonly string[] {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
  }
  return value.filter((entry) => entry.trim() !== '');
}

export function createCsvFilterSetter(setter: (value: string | null) => unknown) {
  return (value: string | string[]) => {
    const joined = Array.isArray(value)
      ? value
          .map((entry) => entry.trim())
          .filter(Boolean)
          .join(',')
      : value.trim();
    void setter(joined || null);
  };
}
