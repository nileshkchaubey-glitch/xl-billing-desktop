/** Read-only search port. Results are current catalog IDs, never inferred Items. */
export interface ItemSearch {
  search: (query: string) => readonly string[];
}
