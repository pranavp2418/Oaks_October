# Bayline EHS

Bayline EHS is a working customer-implementation demo for a fictional three-site manufacturer. It uses synthetic data and stores workspace edits in each visitor's browser. The Vercel API runs validation and SQL reporting on demand. It has no shared records, authentication, or data-retention backend.

## Walkthrough

1. Open **Implementation → Configuration**, load the sample XML, validate it, and apply the preview. The import makes the work order reference required, sets the risk threshold to 10, and assigns follow-ups to Morgan Reed.
2. Submit a near miss with severity 4, likelihood 4, and a synthetic work order reference. Confirm the linked action under **Corrective actions**, then update its status.
3. Complete an inspection with a failed check. Open the linked follow-up and review the audit activity.
4. Open **Reports**, filter to a site, and download the SQL report as a CSV for Excel.
5. Open **Implementation → API & Postman**. Use the built-in console or download and import the Postman collection. Set `baseUrl` to the live deployment or to `http://127.0.0.1:4178` for a local run.

The Safety Lead and Field Reporter switch demonstrates differences in the app's controls. It is a UI simulation. The API endpoints are stateless and accept fictional data only. Risk scores are a configurable example for the demo.

## Local development

Requires Node.js 24.

```sh
npm ci
npm test
npm run dev
```

The API uses `/api/workspace?op=...`. GET operations include `health`, `seed`, `site-report`, and `report-csv`. POST operations include JSON `incident-preview`, `config-validate`, `site-report`, and `report-csv`, and XML `config-preview`. POSTing a report snapshot returns an aggregate and never writes it to a server store.
