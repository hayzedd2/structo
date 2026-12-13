export interface FieldIssue {
  name?: string;
  reason: string;
}

export class StructoError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: FieldIssue[];

  constructor(
    message: string,
    options: { status?: number; code?: string; fields?: FieldIssue[] } = {},
  ) {
    super(message);
    this.name = "StructoError";
    this.status = options.status ?? 400;
    this.code = options.code ?? "invalid_input";
    this.fields = options.fields ?? [];
  }
}

export function isStructoError(error: unknown): error is StructoError {
  return error instanceof StructoError;
}

export function fieldIssue(name: string, reason: string): FieldIssue {
  return { name, reason };
}
