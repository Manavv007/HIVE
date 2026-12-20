# How HIVE recovers interrupted checks

## What the board measures

Each numbered row represents one compute session in this mission. Its bar shows accepted results divided by 48. A worker without a current lease is idle, which includes closed browsers. A person can open several sessions. The board makes no estimate of unique people or machines.

A worker claims one cell at a time. When all unchecked cells are held by others, an available worker pauses inference and listens to the mission event stream. A release or expiry makes the cell available. Waiting workers compete for a fresh lease inside the existing SQLite transaction. A two-second retry covers missed events. Hiding the page, stopping or reaching the original time limit ends participation, including standby. If all workers leave, the next opt-in session can resume the remaining work.

The coordinator records each new compute lease once. On an upgrade it imports existing compute receipts and outstanding leases. Lease retries preserve the same ID. The board uses the order of first claims to assign display numbers and publishes aggregate counts and up to five cell handoffs. Bearer tokens and compute masks stay out of the public snapshot. Claims and receipts persist in the local database. Production deployment needs a retention policy.

A handoff means a different session took responsibility for the same cell. This can follow a stop, timeout or quarantined upload. The recovered count increases only when a replacement passes validation. A repeated submission with the original parameters returns the same receipt. An obsolete submission cannot replace a newer lease. The unique completion constraint remains the final guard.

## Reproduce the disconnection

After a normal build, stop any local HIVE server and run the following from the repository root.

```sh
npm test
npx playwright test recovery.spec.mjs
```

The [browser test](../tests/recovery.spec.mjs) uses three isolated Chromium contexts, actual ONNX inference and a fresh in-memory coordinator. It withholds the first session’s 26th upload, blocks graceful release and takes that browser offline. The other two finish the available work, then wait for the 12-second lease to expire. The test checks the live board, reloads the page, reads the agent action and replays the stale upload. It also opens the recovered cell at a 390 px viewport width.

![Captured session counts and the D2 handoff](session-handoff.png)

In the pictured run the first session contributed 25 cells. The others contributed 12 and 11. One of those checks recovered D2. The late upload received HTTP 409. The split can vary. The invariant is 48 accepted cells, exactly one recovery, no active leases and no quarantines. This verifies coordination within one machine. Physical devices, a remote network and multiple server replicas remain untested.

## Local inference

The optional [agent probe](../scripts/agent-probe.mjs) runs two fixed prompts through the Cognizant engine. It allows only the three loopback sites and the local inference endpoint. It refuses authorized HTTP requests and mission API writes. It approves the known local mission peer for the test only. Normal browser sessions retain their consent prompt. The probe expects a fresh empty mission.

We tested llama.cpp build b13550 on CPU with Qwen3-1.7B Q4_K_M from [Unsloth](https://huggingface.co/unsloth/Qwen3-1.7B-GGUF), file SHA-256 `b139949c5bd74937ad8ed8c8cf3d9ffb1e99c866c823204dc42c0d91fa181897`. This optional 1.11 GB model stays on the host. It never ships in the volunteer worker. Bring your own reviewed model file and compatible llama-server binary to repeat this experiment. No API key is needed.

In terminal one, run the local server on loopback.

```sh
llama-server -m Qwen3-1.7B-Q4_K_M.gguf -a qwen3-1.7b --host 127.0.0.1 --port 8099 --parallel 1 --ctx-size 8192 -t 6 --temp 0 --reasoning off --no-webui --cors-origins http://localhost:4173,http://localhost:4174,http://localhost:4175
```

In a second terminal, use a local build and temporary database. These commands use POSIX shell syntax.

```sh
HIVE_ROUTER=http://127.0.0.1:8099/v1 HIVE_LOCAL_MODEL=1 HIVE_MODEL=qwen3-1.7b npm run build
HIVE_DB=:memory: npm start
```

In a third terminal, run `node scripts/agent-probe.mjs`. Use CHROME_PATH for an installed browser or install Playwright Chromium. Stop both servers and run a normal `npm run build` afterwards to restore the default configuration before the scripted tests.

The probe checks for a real local model, an actual queue read, correct progress on the empty mission, the named peer contact and a budget tool result. The host prompt names the intended tools. This measures a guided interaction. It does not certify general conversational reliability, a hosted provider or the hackathon’s live judging configuration.

An early run confused open tasks with accepted work. Another correctly identified the eligible review mode but suggested the visitor could finish the entire queue. The action now supplies separate summary sentences and distinguishes budget eligibility from throughput. The progress board and coordinator enforce the actual state. Agent advice cannot claim a task, submit a vote or export a decision.
