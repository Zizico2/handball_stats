export function sqliteErrorText(error: unknown): string {
  if (error == null) return "";
  if (typeof error === "string") return error;
  if (typeof error !== "object") return String(error);
  const code =
    "code" in error && typeof error.code === "string" ? error.code : "";
  const message =
    "message" in error && typeof error.message === "string"
      ? error.message
      : "";
  const cause = "cause" in error ? sqliteErrorText(error.cause) : "";
  return `${code} ${message} ${cause}`;
}

export function isUniqueConstraintError(error: unknown): boolean {
  return /SQLITE_CONSTRAINT_UNIQUE|CONSTRAINT_UNIQUE|unique constraint failed/i.test(
    sqliteErrorText(error),
  );
}
