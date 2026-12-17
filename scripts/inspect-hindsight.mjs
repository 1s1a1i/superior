const HS = "http://localhost:8888";
const BANK = "superior";
const j = async (u) => (await fetch(HS + u)).json();
const models = await j(`/v1/default/banks/${BANK}/mental-models?detail=full`);
const list = models.mental_models || models.items || models;
for (const m of list) {
  const rr = m.reflect_response || {};
  console.log(`- ${m.name} (${m.id}): content=${(m.content || "").length} stale=${m.is_stale} failed_at=${m.last_refresh_failed_at || "-"} refreshed=${m.last_refreshed_at || "-"} tags=${JSON.stringify(m.tags)} trigger=${JSON.stringify(m.trigger || {}).slice(0, 220)} respKeys=${Object.keys(rr).join(",")}`);
  const err = rr.error || rr.structured_output_error || rr.reflect_response_error;
  if (err) console.log("   err:", String(JSON.stringify(err)).slice(0, 300));
  if (rr.trace) {
    const t = rr.trace;
    console.log("   trace:", String(JSON.stringify(t)).slice(0, 260));
  }
}
const ops = await j(`/v1/default/banks/${BANK}/operations?limit=12`);
const ol = ops.operations || ops;
console.log("\noperations:");
for (const o of ol.slice(0, 12)) {
  console.log(`- ${o.type} ${o.status} id=${o.id} created=${o.created_at} error=${o.error_message || o.error || ""}`);
}
