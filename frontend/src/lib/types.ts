export interface ParentMetadata {
  Domaine?: string;
  Section?: string;
}

export interface ParentDoc {
  parent_id: string;
  content: string;
  metadata: ParentMetadata;
  breadcrumb: string;
}

export interface ChildDoc {
  child_id: string;
  text_for_embedding: string;
  raw_chunk: string;
  parent_id: string;
  metadata: ParentMetadata;
  score?: number;
}

export interface RagResult {
  parentStore: Record<string, ParentDoc>;
  parentsList: ParentDoc[];
  childIndex: ChildDoc[];
  matchedChildren: ChildDoc[];
  contextsForLlm: ParentDoc[];
}
