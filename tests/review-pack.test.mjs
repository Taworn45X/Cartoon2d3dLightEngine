import test from "node:test";
import assert from "node:assert/strict";
import { formatReview } from "../core/qa/review-pack.mjs";

test("review keeps technical facts separate from unreviewed visual quality and covers final partial interval", () => {
  const report = formatReview({ video: "food.mp4", interval: 2, probe: {
    format: { duration: "5.1" },
    streams: [{ codec_type: "video", width: 540, height: 960 }, { codec_type: "audio" }],
  } });
  assert.match(report, /Audio stream: พบ/);
  assert.match(report, /ยังไม่ตรวจ/);
  assert.match(report, /4\.00–5\.10/);
  assert.doesNotMatch(report, /สถานะ: \*\*ผ่าน/);
});

test("review identifies absent audio and rejects missing video or invalid intervals", () => {
  const probe = { format: { duration: "1" }, streams: [{ codec_type: "video", width: 320, height: 480 }] };
  assert.match(formatReview({ video: "water.mp4", probe }), /Audio stream: ไม่พบ/);
  assert.throws(() => formatReview({ video: "x", probe, interval: 0 }), /interval/);
  assert.throws(() => formatReview({ video: "x", probe: { format: { duration: "1" }, streams: [] } }), /video stream/);
});
