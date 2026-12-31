# HIVE · Submission kit

[Devpost draft](devpost.md) · [Recording script](demo.md) · [Judge walkthrough and release audit](judge-review.md)

Use the [volunteer hub](https://hive-host.bhavsarmanav14.workers.dev/) as the project URL after checking the deployed revision. Captured in Chromium from local build 3c7f092. The consent flow uses a scripted model and a real local queue. The review and decision use isolated test data. Retain [imagery attribution](../../NOTICE) in the submission.

## Suggested gallery order

1. [Hub](01-hub.jpg) — Compare two Christchurch surveys.
2. [Task finder](02-match.jpg) — Match one minute and 5 MB to two publishers without chat.
3. [Permission](03-permission.jpg) — Inspect the partner and question before allowing contact. Scripted model.
4. [Review](05-review.jpg) — Mark the spot that needs attention.
5. [Receipt](06-receipt.jpg) — Trace a saved answer back to its photos.
6. [Outcome](08-confirmed.jpg) — A test decision adds one square to a local export.
7. [Shared compute](09-cpu.jpg) — Check 48 areas on a browser CPU in a separate run.
8. [Evidence](10-evidence.jpg) — Compare inspection strategies on four blocks.
9. [Pointe-Noire](11-field.jpg) — Practice judging roof visibility from one survey.

## How a request travels

```mermaid
flowchart TD
  V[Volunteer] --> H[Browser · HIVE guide]
  H --> B[Local budget tool]
  H --> C{Allow a public question?}
  C -->|Decline| U[Availability unknown]
  C -->|Approve| M[Mission desk in the browser]
  M -->|Read public counts| Q[(Mission queue)]
  M -->|Separate approval| E[Evidence desk]
  E --> R[Benchmark and limitations]
  V -->|Explicit Start| S[Review or browser CPU session]
  S -->|Lease and result| Q
  Q --> D[Curator review]
  D --> G[Confirmed areas · GeoJSON]
  V --> P[Practice · no queue access]
  classDef human fill:#dfff83,color:#12362d,stroke:#30674d
  class V,C,D human
```

Chat sends messages and tool results to the configured model provider. The visitor's key stays on the provider route. Partner agents run in the caller's browser and use origin-restricted bridges. The direct task finder separately checks public availability without chat. The alternative Pointe-Noire publisher has its own queue and exports unverified observations.

Before submitting, confirm the deployed release, check the links in a private window, verify permissions and replace any recorded secrets by re-recording the affected shot. Upload the entrant-narrated video to public YouTube and add its link in Devpost.
