const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const ADMIN_PIN = process.env.ADMIN_PIN || "2027";
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "party2027";
const PER_YEAR = Number(process.env.PER_YEAR || 30);

async function loginAdmin() {
  const checkRes = await fetch(`${BASE_URL}/api/admin/login`);
  const checkJson = await checkRes.json();

  const payload = checkJson.needsSetup
    ? {
        mode: "setup",
        username: ADMIN_USER,
        displayName: "Load Test Admin",
        password: ADMIN_PASS,
        setupPin: ADMIN_PIN,
      }
    : { mode: "login", username: ADMIN_USER, password: ADMIN_PASS };

  const loginRes = await fetch(`${BASE_URL}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!loginRes.ok) throw new Error(`Admin login failed: ${loginRes.status}`);
  return loginRes.headers.get("set-cookie")?.split(";")[0] || "";
}

async function runConcurrentBuzz(joined, openState) {
  const start = performance.now();
  const buzzResults = await Promise.all(
    joined.map((p) =>
      fetch(`${BASE_URL}/api/buzz`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: p.id,
          playerToken: p.playerToken,
          roundId: openState.roundId,
          attemptNo: openState.attemptNo,
        }),
      }).then((r) => r.json())
    )
  );
  return {
    elapsedMs: Math.round(performance.now() - start),
    buzzResults,
  };
}

async function main() {
  const cookie = await loginAdmin();

  await fetch(`${BASE_URL}/api/admin/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ presetId: "classic_team" }),
  });

  const stateRes = await fetch(`${BASE_URL}/api/state`);
  const { state: initState } = await stateRes.json();

  const joined = [];
  for (const year of initState.years.slice(0, 4)) {
    for (let i = 1; i <= PER_YEAR; i++) {
      const res = await fetch(`${BASE_URL}/api/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: `T_${year.id}_${i}`, yearId: year.id }),
      });
      const json = await res.json();
      if (json.ok) joined.push(json.player);
    }
  }
  console.log(`Joined ${joined.length} players`);

  // 1. Classic Team test
  const openClassic = await fetch(`${BASE_URL}/api/admin/round`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ action: "open" }),
  }).then((r) => r.json());

  const classicRun = await runConcurrentBuzz(joined, openClassic.state);
  const classicWinners = classicRun.buzzResults.filter((r) => r.isWinner).length;
  const afterClassic = await fetch(`${BASE_URL}/api/state`).then((r) => r.json());
  console.log("Classic run:", {
    elapsedMs: classicRun.elapsedMs,
    totalRequests: classicRun.buzzResults.length,
    winnersReported: classicWinners,
    deduplicatedQueueLength: afterClassic.state.queue.length,
  });

  if (classicWinners !== 1) throw new Error(`Expected 1 classic winner, got ${classicWinners}`);
  if (afterClassic.state.queue.length > 4) {
    throw new Error(`Expected <= 4 queued groups, got ${afterClassic.state.queue.length}`);
  }

  // 2. Speed Order test (verifies Top 15 broadcast cap + full personal rank receipts)
  await fetch(`${BASE_URL}/api/admin/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ presetId: "speed_order" }),
  });

  const openSpeed = await fetch(`${BASE_URL}/api/admin/round`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ action: "open" }),
  }).then((r) => r.json());

  const speedRun = await runConcurrentBuzz(joined, openSpeed.state);
  const rankedResponses = speedRun.buzzResults.filter((r) => r.ok && typeof r.rank === "number").length;
  const afterSpeed = await fetch(`${BASE_URL}/api/state`).then((r) => r.json());
  console.log("Speed Order run:", {
    elapsedMs: speedRun.elapsedMs,
    rankedResponses,
    cappedQueueLength: afterSpeed.state.queue.length,
    queueTotalCount: afterSpeed.state.queueTotalCount,
  });

  if (rankedResponses !== joined.length) {
    throw new Error(`Expected ${joined.length} ranked responses, got ${rankedResponses}`);
  }
  if (afterSpeed.state.queue.length !== Math.min(15, joined.length)) {
    throw new Error(`Expected capped queue length ${Math.min(15, joined.length)}, got ${afterSpeed.state.queue.length}`);
  }

  // Restore classic_team preset and clean up test players
  await fetch(`${BASE_URL}/api/admin/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ presetId: "classic_team" }),
  });
  await fetch(`${BASE_URL}/api/admin/players?scope=players`, {
    method: "DELETE",
    headers: { Cookie: cookie },
  });
  console.log("Load test passed (Classic + Speed Order) and test players cleaned up.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
