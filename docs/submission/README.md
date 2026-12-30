# HIVE · Submission kit

[Devpost draft](devpost.md) · [Recording script](demo.md) · [Judge walkthrough and release audit](judge-review.md)

Use the [volunteer hub](https://hive-host.bhavsarmanav14.workers.dev/) as the project URL. The screenshots below come from a local production build of 83bc957. The two practice views use real survey imagery and record no votes. Preserve the visible image credits and include [attribution](../../NOTICE).

## Suggested gallery order

1. [Volunteer hub](01-hub.jpg) — Compare a decade of Christchurch imagery before choosing whether to contact a publisher.
2. [Review a roof](02-review.jpg) — Place a pin on the newer image or choose Unsure when the view is ambiguous.
3. [Second publisher](03-field.jpg) — In Pointe-Noire, a single survey supports a visibility check only.
4. [Inspection evidence](04-evidence.jpg) — Compare four ways to spend ten inspections, then test whether the result depends on location.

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
