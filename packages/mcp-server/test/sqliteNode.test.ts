import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ANY_PATCH } from "@dota-coach/core";
import { describe, expect, it } from "vitest";
import { SqliteNodeStorage } from "../src/storage/sqliteNode";

describe("SqliteNodeStorage", () => {
  it("guarda, lee, invalida por parche y persiste en disco", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "dc-test-")), "t.db");
    const s = new SqliteNodeStorage(path);
    await s.set({ key: "od:heroStats", patch: "7.42", fetchedAt: 1, data: [{ id: 1 }] });
    await s.set({ key: "od:match:5", patch: ANY_PATCH, fetchedAt: 2, data: { ok: true } });
    await s.setMeta("current_patch", "7.42");
    expect(await s.get("od:heroStats")).toEqual({ key: "od:heroStats", patch: "7.42", fetchedAt: 1, data: [{ id: 1 }] });

    expect(await s.deleteOtherPatches("7.42a")).toBe(1);
    expect(await s.get("od:heroStats")).toBeNull();
    s.close();

    const again = new SqliteNodeStorage(path);
    expect(await again.get("od:match:5")).not.toBeNull();
    expect(await again.getMeta("current_patch")).toBe("7.42");
    await again.set({ key: "od:x_1", patch: "p", fetchedAt: 0, data: 1 });
    await again.set({ key: "od:xy", patch: "p", fetchedAt: 0, data: 1 });
    expect(await again.clear("od:x_")).toBe(1); // el "_" no actúa como comodín
    again.close();
  });
});
