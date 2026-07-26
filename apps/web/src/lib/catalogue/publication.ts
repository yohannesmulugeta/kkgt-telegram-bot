export type PublicationRecord = {
  is_public?: boolean | null;
  technical_review_status?: string | null;
  approved_source_document_id?: string | null;
  approved_at?: string | null;
  last_reviewed_at?: string | null;
};

export function isPublicProductRecord(record: PublicationRecord): boolean {
  return Boolean(
    record.is_public
      && record.technical_review_status === "approved"
      && record.approved_source_document_id
      && record.approved_at
      && record.last_reviewed_at,
  );
}

export function trimSearch(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 80) throw new Error("search_too_long");
  return trimmed;
}

export function visibleFilterGroups(groups: Record<string, unknown[]>): string[] {
  return Object.entries(groups).filter(([, values]) => values.length > 0).map(([key]) => key);
}

