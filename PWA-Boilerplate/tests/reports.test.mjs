import assert from "node:assert/strict";
import { readdir, stat } from "node:fs/promises";
import test from "node:test";

const reports = new URL("../docs/reports/", import.meta.url);
const pattern = /^(\d{3})_([A-Z][a-z]+)_(\d{4}-\d{2}-\d{2})$/;

test("report folders are uniquely numbered, well named, and contain REPORT.md", async () => {
  const entries = await readdir(reports, { withFileTypes: true });
  const numbers = new Set();
  for (const entry of entries.filter((item) => item.isDirectory())) {
    const match = entry.name.match(pattern);
    assert.ok(match, `${entry.name} must look like 001_Feature_2027-01-01`);
    const [, number, , date] = match;
    assert.notEqual(number, "000", `${entry.name} must start at 001`);
    assert.ok(!numbers.has(number), `${entry.name} reuses number ${number}`);
    numbers.add(number);
    const parsed = new Date(`${date}T00:00:00Z`);
    assert.ok(
      !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date,
      `${entry.name} has an invalid date`,
    );
    const report = await stat(new URL(`${entry.name}/REPORT.md`, reports)).catch(() => null);
    assert.ok(report?.isFile(), `${entry.name} needs a REPORT.md`);
  }
});
