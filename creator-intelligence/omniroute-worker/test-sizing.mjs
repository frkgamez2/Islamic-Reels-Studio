// Offline: request sizing learns from providers' "Requested N" errors; failure causes are classified.
// Run: node --no-warnings test-sizing.mjs
const { estimateTokens, fitsRequest, learnSize, classifyFailure, _sizeCorrection } = await import(new URL("./worker.js", import.meta.url));
const ok = []; const check = (n, c, d = "") => { ok.push(c); console.log(`${c ? "ok  " : "FAIL"} ${n}${d ? " — " + d : ""}`); };
const id = "groq/openai/gpt-oss-20b";
// ~25,000 characters of code: the old chars/3.6 rule estimated 6,945 tokens and sent it; Groq counted 11,895 with max_tokens 1024
const body = { messages: [{ role: "user", content: "x".repeat(25000) }], max_tokens: 1024 };
check("old rule would have sent it (6,945 + 1,024 ≤ 8,000)", Math.ceil(25000 / 3.6) + 1024 <= 8000);
check("new estimate already refuses it", !fitsRequest(id, body), `estimate ${estimateTokens(body, id)}`);
const smaller = { messages: [{ role: "user", content: "x".repeat(19000) }], max_tokens: 1024 };
const before = fitsRequest(id, smaller);
learnSize(id, body, "Request too large for model `openai/gpt-oss-20b` ... Limit 8000, Requested 11895, please reduce");
check("correction learned from the error", _sizeCorrection[id] > 1.3, `factor ${_sizeCorrection[id]?.toFixed(2)}`);
check("a 19,000-char request that fit by guess is now kept off this model", before && !fitsRequest(id, smaller));
check("other models are unaffected", fitsRequest("groq/openai/gpt-oss-120b", smaller));
learnSize("cfai/@cf/qwen/qwen2.5-coder-32b-instruct", { messages: [{ role: "user", content: "y".repeat(90000) }] }, "your prompt contains at least 32769 input tokens");
check("vLLM context errors also teach the size", (_sizeCorrection["cfai/@cf/qwen/qwen2.5-coder-32b-instruct"] || 0) > 1);
check("cause: daily quota", classifyFailure(429, "4006: you have used up your daily free allocation of 10,000 neurons") === "daily free quota used up (resets daily)");
check("cause: too large", classifyFailure(413, "Requested 7200") === "request too large for this model's free limits");
check("cause: timeout", classifyFailure(0, "network: The operation was aborted due to timeout") === "timed out");
check("cause: overloaded", classifyFailure(503, "This model is currently experiencing high demand") === "provider overloaded");
const pass = ok.every(Boolean); console.log(pass ? "PASS" : "FAIL"); process.exit(pass ? 0 : 1);
