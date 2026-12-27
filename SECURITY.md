# HIVE safety and incident response

Report suspected security incidents privately to the operator or through GitHub private vulnerability reporting if enabled. Include the role, UTC time, release commit and observed behavior. Remove API keys, tokens, screenshots of private data, request headers and database contents. Reproduce issues only in an isolated local rehearsal.

## Public pilot limits

Node and Cloudflare apply the same application limits per client address and coordinator in each fixed clock minute.

| Operation | Maximum |
| --- | ---: |
| Counted writes, including starts and curator requests | 500 |
| Session starts, including field review starts on the field coordinator | 30 |
| Audit and decision requests combined, including failed authorization | 20 |
| Distinct address entries per coordinator | 4,096 |

Stop requests stay available at capacity. Normal release and token checks still apply. HTTP 429 includes a 60-second retry suggestion. Let the user retry a new grant explicitly. Never replay a decision automatically.

Each coordinator keeps one table in memory and clears it on the first counted request of a new minute. Restart or eviction resets counters. Idle tables can remain resident. The limiter writes no addresses to SQLite. Hosting and proxy logs have separate retention settings. Keep Node bound to loopback behind the configured trusted proxy. Shared networks share allowances, and a missing address falls into a shared bucket.

These limits reduce accidental bursts. They do not establish a unique volunteer identity, prevent coordinated submissions, or cap provider billing. Reads, stop requests and field body parsing still consume resources. Maintain independent curator review before acting on findings.

Commands accept UTF-8 JSON objects up to 2,048 bytes, or 7,168 bytes for results. Never put credentials in a mission payload. Keep databases and backups private because they can contain session identifiers.

## Containment and recovery

1. Check the affected role and release at /api/health. Record counts and timestamps without copying bearer credentials.
2. Set PAUSE to 1 on each affected mission or field Worker to block new grants. Existing sessions can finish or stop. Set FREEZE to 1 to suspend covered exports and audit downloads. Public state and previously downloaded data remain available.
3. Remove or rotate a compromised CURATOR_KEY on mission. For chat incidents set CHAT_OFF to 1 on affected sites and revoke exposed model keys with the provider. Already loaded tabs may still run.
4. Follow the [hosting guide](docs/judging.md) for rollback. Preserve storage and review disputed findings before reopening. For Node use the [release controls](docs/release.md).
5. Rehearse on isolated data, check all four health responses and restore access in stages. Verify the flags after each change. Never use the public task pool for automated testing.
