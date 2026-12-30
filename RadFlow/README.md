# RadFlow — AI-Assisted Enterprise Imaging Triage & HL7/DICOM Workflow Monitor

A full-stack, synthetic clinical IT training lab modeling surgical imaging order operations across EHR, interface engine, RIS worklist, modality acquisition, PACS archival and result delivery. Designed for application analyst workflow practice, not diagnostic use.

## Run
Node 20+; no package dependencies.
```sh
npm test
npm run dev
```
Open http://localhost:3000. Deploy on Vercel from this directory with the Other framework preset.

## Try the analyst scenario
1. Select an open order in the workflow monitor. Review the mismatched MRN or other fault at the affected stage.
2. Inspect HL7 ORM/ORU messages and matching ACK control IDs; inspect DICOM study/series/SOP identifiers and download a synthetic Part 10 secondary-capture phantom fixture.
3. Generate a triage draft. Only an allowlisted scenario code reaches the server; no patient identifiers, raw messages or free text are sent to a model.
4. Review the evidence and approve the sandbox runbook. The case becomes Pending QA, never automatically closed.
5. Toggle an upgrade candidate to demonstrate a failed duplicate check; roll back, then validate and close.
6. Export the SOP, audit events, QA results and order queue for a mock handoff.

## Architecture
- Browser console: JavaScript ES modules, CSS, search/filters, browser-local state, incident review, configuration register, audit/downloads.
- Node/Vercel APIs: GET /api/orders returns 72 scripted synthetic studies; POST /api/triage accepts exactly one known fault code.
- Core engine: six fault classes across a six-stage chain, deterministic HL7 v2.5.1-style message construction/parsing, DICOM metadata and generated secondary-capture binary fixture, reviewed remediation and ten QA checks.
- AI safety: optional OpenAI chat-completions integration via server-only OPENAI_API_KEY and optional OPENAI_MODEL. Uses an allowlisted evidence payload, structured response validation, rejects incorrect categories/configuration, uses only deterministic remediation and requires review. Without credentials, the app transparently uses deterministic runbooks. No LLM credentials are included.
- Tests: Node test runner covers seeded data, fault detection, changes, upgrade regression, ACK correlation, metadata, DICOM fixture framing, AI payload and routing gates, API validation, SOP export.

## Limitations and privacy
All identities, order IDs, case details and pixels are fictional. Orders and results are illustrative HL7 messages, not a conformant network interface. DICOM metadata and generated test fixture are educational, not validated for hospital use; no real PACS/DICOM networking, EHR/Epic integration, clinical decision support, live patient data, shared datastore, access controls, or HIPAA compliance claim. Browser-local audit records are editable and not an immutable production audit system. Do not enter real PHI. Never apply the example runbooks to real systems without policy, senior analyst supervision, and approved procedures.
