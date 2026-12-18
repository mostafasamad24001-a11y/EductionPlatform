export function contentListSearchSuffix(
  searchParams: URLSearchParams,
): string {
  const query = searchParams.toString();
  return query ? `?${query}` : "";
}

export function readContentOffset(
  searchParams: URLSearchParams,
  key: "offeringsOffset" | "itemsOffset",
): number {
  const value = Number(searchParams.get(key) ?? "0");
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}
