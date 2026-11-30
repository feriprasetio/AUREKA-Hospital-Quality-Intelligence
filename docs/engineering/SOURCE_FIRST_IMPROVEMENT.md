# Source-first improvement

A source record that uses SourceLinkedActionsPanel now supports explicit creation of a canonical RTL with complete PDCA/PDSA plan and its source link in one database transaction. The database reuses existing governance APIs and validates the source catalog, access, assignment and idempotency receipt. No action is automatically created from historical clinical data or unreviewed meeting minutes. Secretariat register now includes this panel. Creation is available only to existing authorized ADMIN/PMKP actors. Positive end-to-end UAT and remaining source-specific screens require review.

All 13 source types now have a mounted source panel, including indicator profile, proactive/reactive FMEA, priority area, annual activity, Secretariat meeting, education and SOP. Static source coverage test verifies mounting, not positive authenticated end-to-end execution. Profile and SOP links remain tied to the specific stored source ID, not a fabricated version mapping.
