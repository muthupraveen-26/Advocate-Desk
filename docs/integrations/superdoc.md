# SuperDoc v2.29.0 — verified runtime capabilities

Findings below were **executed at runtime** (Chrome via Playwright against the
installed `superdoc@2.29.0` build), not read from docs. Probe scripts:
`verification/baseline/editor-probes/superdoc-probe*.mjs`, sample DOCX generator
`verification/baseline/editor-probes/make-probe-docx.mjs`, verification `verification/baseline/editor-probes/check-roundtrip.mjs`.
(The temporary `/dev-probe` Next route used by the probe scripts was removed
after recording; recreate it if you want to re-run the probes.)

## Verified working

| Capability | Verified method |
|---|---|
| Blank DOCX instance | `new SuperDoc({selector, document: null, ui:{toolbar:{container}}})`, `onReady` fires |
| Document API access | `superdoc.activeEditor.doc` (facade; `superdoc.documentApi` doesn't exist) |
| `sections.list()` | returns `{ total, items: [SectionDomain] }`; `SectionDomain.address.sectionId` is the stable target |
| Two columns | `doc.sections.setColumns({target:{kind:'section',sectionId},count,gap,equalWidth:true})` → `{success:true, section, appliedChangeMode:'direct'}`; subsequent `list()` shows `{count:2,gap,equalWidth}` |
| Import fidelity | Real ODT-style two-section DOCX imported: section list matches source (2 sections, `columns.count:2` on the first); no `onContentError`/`onException` |
| True pagination | `.superdoc-page` DOM nodes rendered (3 pages for an A4-size two-column doc), page heights ≈ A4 |
| Section break authoring | `doc.create.sectionBreak({at:{kind:'documentEnd'}})` → success; sections total 1→2 |
| Export DOCX | `superdoc.export({exportType:['docx'],exportedName})` → real `Blob` (`application/vnd.openxmlformats-...`), valid ZIP (`PK\x03\x04`) |
| Column-break authoring | `doc.insert({ type:'ooxml', value:'<w:p><w:r><w:br w:type="column"/></w:r></w:p>', namespaces:{w:'http://schemas.openxmlformats.org/wordprocessingml/2006/main'} })` → `{success:true}`; the exported DOCX genuinely contains `<w:br w:type="column"/>` (byte-verified) |
| Current selection | `await doc.selection.current()` → `{ empty, selectionTarget, activeMarks, ... }`; `selectionTarget` is the canonical insert target |
| Insert at selection | `doc.insert({type:'ooxml', value, namespaces, target:{kind:'selection', start, end}})` accepted; with an empty caret the app falls back to append-at-end |
| `activeEditor.commands` | exists as an object but key enumeration returned empty in headless click context — formatting goes through the built-in toolbar (`ui.toolbar`) and `editCommands` groups (`history`,`text`,`formatting`,`lists`,...) instead |

## Not asserted / implemented differently

- **Separator lines between columns**: the importer/list exposes no separator
  property and the sections API has no such field → not offered in the UI
  (documented limitation).
- **Destinations like Word's "Column width equalization"**: TBD by `equalWidth`.

## Import/authoring marker semantics

- `<w:br w:type="column"/>` imports cleanly and exports unchanged — the
  authoring path inserts exactly this marker, so generated files stay
  Word-compatible.
