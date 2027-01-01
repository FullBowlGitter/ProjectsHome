# Reports

Each feature report or audit gets its own numbered folder here, containing the report and all of its artefacts (screenshots, recordings, JSON evidence, logs, exports).

## Naming

`NNN_Type_YYYY-MM-DD`, for example `001_Feature_2027-01-01` then `002_Audit_2027-01-01`.

- `NNN` is a three-digit sequence shared by all report types, starting at `001`. Use one more than the highest existing number; never reuse or renumber a number after it is merged.
- `Type` is `Feature` or `Audit`. Add another type only when the user asks for it, using a single capitalised word.
- The date is the day the report is created, written as `YYYY-MM-DD`.
- Add follow-up findings to the existing report for the same piece of work; start a new folder for separate work.

If two branches claim the same number, whichever merges second takes the next free number before merging.

## Contents

```text
001_Feature_2027-01-01/
  REPORT.md
  artefacts/   (optional)
```

Every folder contains `REPORT.md`:

```markdown
# [Feature or audit title]

- **Type:** Feature | Audit
- **Date:** YYYY-MM-DD
- **App release / commit:** [release number and commit]
- **Tested on:** [browser, device, iOS version; state when not tested]

## Summary
## Scope and method
## Findings or changes
## Evidence
## Open risks and follow-ups
```

Link each artefact from `REPORT.md` using a relative path and say what it shows. Use synthetic data only; never include real personal records, backups, credentials, or tokens.
