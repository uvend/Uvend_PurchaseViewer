export function parseMeterNumber(text: string) {
  const runs = text.match(/\d+/g) ?? [];
  return runs.sort((left, right) => right.length - left.length)[0] ?? "";
}
