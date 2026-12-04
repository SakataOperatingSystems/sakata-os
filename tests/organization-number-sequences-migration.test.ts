import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20260919015000_create_organization_number_sequences.sql",
    import.meta.url,
  ),
  "utf8",
).replace(/\r\n/g, "\n");

describe("organization number sequence migration", () => {
  it("revokes public execution from the declared four-argument function", () => {
    expect(migration).toContain(
      "revoke all on function public.next_organization_number(uuid, text, integer, text)",
    );
    expect(migration).not.toMatch(
      /revoke all on function public\.next_organization_number\(uuid, text, integer\)/,
    );
    expect(migration).toContain(
      "grant execute on function public.next_organization_number(uuid, text, integer, text)",
    );
  });
});
