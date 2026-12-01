# Spatial shell — Arctic Continuum v2.0

The authenticated shell is now the permanent spatial navigation implementation in HomeClient and ArcticCategoryNavigation. Old nav bookmarks are migrated in place. The separate data-first preference remains reversible. Navigation position and mode are browser preferences, with the lateral expanded rail compacted at narrow widths. These preferences are presentation only; all destinations still come from the same authorized registry. This describes current implementation, not blanket approval of a different navigation specification.

## Ownership and release gates

- Spatial shell geometry: the component-specific rules in app/aureka-global.css; legacy mobile/desktop header grids must not match the spatial root.
- Shared reading surfaces and preference tokens: app/aureka-canvas-preferences.css. Preserve control and modal borders; do not add a new override stylesheet.
- Dashboard/validation controls consume shared size, density and heading tokens. No change to validation RPCs or roles.
- Browser smoke covers primary destinations at desktop, tablet and phone widths in both themes, and checks header geometry and personal validation controls with synthetic data. Release evidence is CI output, not this document.
- Remaining: all 145 mapped screens, all routes/roles, navigation position/mode combinations, manual screen reader/zoom/contrast, real-device performance and authenticated production UAT. Do not remove legacy styles wholesale before auditing their non-spatial consumers.

## Visual material increment — 30 November 2026

Arctic Snow on explicit data-first table frames, opaque header and pinned incident identifier, with solid dark equivalents. Existing modal focus controller, keyboard behavior and status colors remain unchanged.
