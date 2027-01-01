---
name: australian-english-and-metric
description: Use Australian English and metric units in ProjectsHome user-facing copy, documentation, fixtures, and new measurement displays without breaking existing data or interfaces.
---

# Australian English and metric units

- Use Australian English for new or revised UI copy, documentation, release notes, and reports: **colour**, **organisation**, **prioritise**, **centre**, **metre**, **litre**, and **kilometre**. Use **program** in a software context, **licence** as a noun and **license** as a verb, and **practice** as a noun and **practise** as a verb.
- For localised display, use `en-AU` where the platform provides locale-aware formatting. Prefer an unambiguous human-readable date such as `1 January 2027` when space permits. Preserve ISO dates and timestamps for interchange and follow the existing schema and time-zone rules.
- Default to metric display for physical measurements: `5 km` for distance, `75 kg` for mass or training load, `250 mL` for volume, and `180 °C` for temperature. Put a space between a value and unit; use consistent symbols and a conversion or rounding rule appropriate to the domain. Keep technical units such as CSS px and milliseconds where they carry their defined meaning.
- Label units in forms, charts, exports meant for people, and worked examples. For fitness or recipe data, confirm the meaning of an existing value before converting it; never relabel an imperial value as metric. Keep canonical stored values and explicit units where the schema supports them, and round for display rather than repeatedly converting stored values.
- Preserve existing file names, identifiers, protocol keys, imports, vendor names and quoted text. Do not rename public APIs, translate third-party output, or migrate saved records just to enforce a spelling or unit style. If a measurement contract changes, agree the migration and test representative conversions plus save/export/restore before shipping.
