// Return actionable categories, never SDK bodies or failed model generations.
export function modelErrorMessage(error: unknown): string {
  const value = error as { status?: number; message?: string } | null;
  const message = typeof value?.message === "string" ? value.message : "";
  if (value?.status === 429 || /rate.limit|quota|\b429\b/i.test(message)) {
    return "The model provider rate limit was reached. Wait for quota recovery, then create a fresh incident to retry.";
  }
  if (/json_validate_failed|failed to generate json|json|schema|validation/i.test(message)) {
    return "The model returned invalid structured output. No recommendation was accepted.";
  }
  return "The model request failed or its recommendation did not pass validation. No recommendation was accepted.";
}
