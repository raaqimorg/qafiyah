export function cleanPoemTitle(title: string): string {
  return title.replaceAll('"', '');
}
