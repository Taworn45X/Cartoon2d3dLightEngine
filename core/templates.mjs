/**
 * Genre Beat Blueprints for `cli init --template <name>`.
 * Provides valid, pacing-balanced starter skeletons across 2d-sketch, 2d-atmos, and 3d-diorama.
 * Models should treat these as structural/pacing starters and replace plot, scenes, outfits,
 * and dialogue freely for each unique story.
 */

export const VALID_TEMPLATES = Object.freeze([
  "comedy",
  "horror",
  "action",
  "explainer",
  "street_race",
  "cinematic_story",
]);

function pickValid(manifest, field, preferred, fallback) {
  const list = Array.isArray(manifest?.[field]) ? manifest[field] : [];
  for (const cand of preferred) {
    if (list.includes(cand)) return cand;
  }
  return list[0] ?? fallback;
}

/**
 * Build a valid beat-blueprint storyboard for a given slug, style, manifest, and template name.
 *
 * @param {{ slug: string, style: string, manifest: object, template?: string, seed?: number }} opts
 * @returns {object}
 */
export function buildTemplateStoryboard({ slug, style, manifest, template = null, seed = 1 }) {
  const is3d = style === "3d-diorama" || style === "2din3dland";
  const isAtmos = style === "2d-atmos";
  const camWide = pickValid(manifest, "cameras", ["wide-establish", "slow-push", "static"], "static");
  const camClose = pickValid(manifest, "cameras", ["close-up", "slow-push", "static"], "static");
  const camPush = pickValid(manifest, "cameras", ["slow-push", "static"], "static");
  const camPull = pickValid(manifest, "cameras", ["pull-back", "static"], "static");

  if (!template) {
    const starter = {
      meta: { title: slug, fps: 30, width: 1080, height: 1920 },
      style,
      mood: manifest?.moods?.[0] || "calm",
      voice: { provider: "kokoro", id: "m_young_clear", rateCharsPerSec: 14.4, pitch: "+0Hz" },
      music: { mood: isAtmos ? "dread" : "calm", level: 0.16, hushPauseSec: 1.5 },
      shots: [
        {
          id: "s1",
          key: "b1",
          t: "ตัวอย่างประโยคเปิด [สำคัญ]",
          pause: 0.4,
          scene: manifest?.scenes?.[0] || "room",
          camera: manifest?.cameras?.[0] || "static",
        },
      ],
    };
    if (is3d) {
      starter.shots[0].forma_parts = [
        { id: "prop1", pipe: 'box(1.5, 1.5, 1.5) | mat("steel", color=(0.6, 0.7, 0.85), metallic=0.8, roughness=0.3)' },
      ];
    }
    return starter;
  }

  if (!VALID_TEMPLATES.includes(template)) {
    throw new Error(`Unknown template "${template}". Allowed: ${VALID_TEMPLATES.join(", ")}`);
  }

  const base = {
    meta: { title: slug, fps: 30, width: 1080, height: 1920 },
    style,
    seed: Number.isInteger(seed) ? seed : 1,
    voice: { provider: "kokoro", id: "m_young_clear", rateCharsPerSec: 14.4, pitch: "+0Hz" },
    cast: {
      lead: { character: "char_ton@1.0.0", outfit: "outfit_street_jacket@1.0.0" },
      partner: { character: "char_ploy@1.0.0", outfit: "outfit_cafe_dress@1.0.0" },
    },
  };

  if (template === "comedy") {
    return {
      ...base,
      mood: pickValid(manifest, "moods", ["playful", "warm", "calm"], "warm"),
      music: { mood: "playful", level: 0.16, hushPauseSec: 1.5 },
      shots: [
        {
          id: "s1",
          key: "b1",
          t: "วันนี้บอกเลยว่าไม่มีทาง [พลาด] แน่นอน!",
          pause: 0.25,
          scene: "cafe_shop",
          lighting: pickValid(manifest, "lighting", ["warm_desk", "studio-key"], "studio-key"),
          camera: camWide,
          actors: [
            { cast: "lead", pose: "cheering", expression: "smug", hold: "coffee_cup", at: "left" },
            { cast: "partner", pose: "arms_crossed", expression: "curious", at: "right" },
          ],
        },
        {
          id: "s2",
          key: "b2",
          t: "อ้าว... มือลื่นแก้ว [หลุดมือ] เฉยเลย!",
          pause: 0.2,
          scene: "cafe_shop",
          lighting: pickValid(manifest, "lighting", ["warm_desk", "studio-key"], "studio-key"),
          camera: camPush,
          sfx: "pop@0.25",
          actors: [
            { cast: "lead", action: "drop_spill", hold: "coffee_cup", expression: "surprised", at: "left" },
            { cast: "partner", pose: "shocked", expression: "surprised", indicator: "exclamation", at: "right" },
          ],
        },
        {
          id: "s3",
          key: "b3",
          t: "ไหนบอกว่าวันนี้จะไม่ [พลาด] ไง!",
          pause: 0.25,
          scene: "cafe_shop",
          lighting: pickValid(manifest, "lighting", ["warm_desk", "studio-key"], "studio-key"),
          camera: camClose,
          actors: [
            { cast: "lead", pose: "shrug", expression: "tired", indicator: "sweat", at: "left" },
            { cast: "partner", pose: "facepalm", expression: "angry", at: "right" },
          ],
        },
      ],
    };
  }

  if (template === "horror") {
    return {
      ...base,
      mood: pickValid(manifest, "moods", ["horror", "dread", "tense"], "dread"),
      voice: { provider: "kokoro", id: "m_mid_warm", rateCharsPerSec: 13.6, pitch: "-4Hz" },
      music: { mood: "dread", level: 0.18, hushPauseSec: 1.5 },
      shots: [
        {
          id: "s1",
          key: "b1",
          t: "ตีสามแล้ว แต่ปลายทางเดินยังมี [เสียงฝีเท้า]",
          pause: 0.4,
          scene: "haunted_corridor",
          lighting: pickValid(manifest, "lighting", ["flicker", "moonlight", "cold_corridor"], "moonlight"),
          camera: camPush,
          effects: ["fog-heavy"],
          ...(isAtmos ? { transition: "dip-to-black" } : {}),
          actors: [
            {
              cast: "lead",
              pose: pickValid(manifest, "poses", ["back-view", "sneak"], "sneak"),
              hold: "flashlight",
              at: "center",
            },
          ],
        },
        {
          id: "s2",
          key: "b2",
          t: "เงาประหลาดกำลัง [คืบคลาน] เข้ามาใกล้",
          pause: 1.6,
          scene: "haunted_corridor",
          lighting: pickValid(manifest, "lighting", ["dim-backlit", "moonlight"], "moonlight"),
          camera: camWide,
          sfx: "knock@0.3|R*0.85",
          effects: ["fog-heavy", "ghost-orbs"],
          ...(isAtmos ? { transition: "dip-to-black" } : {}),
          actors: [
            { cast: "lead", pose: "scared", expression: "scared", hold: "flashlight", at: "left" },
            { cast: "partner", action: "zombie_walk", silhouette: true, at: "right" },
          ],
        },
        {
          id: "s3",
          key: "b3",
          t: "อย่าหันกลับไป... [วิ่งหนี] ให้ไวที่สุด!",
          pause: 0.25,
          scene: "alley",
          lighting: pickValid(manifest, "lighting", ["noir_rim", "streetlight", "moonlight"], "moonlight"),
          camera: pickValid(manifest, "cameras", ["jolt", "pull-back"], "static"),
          effects: ["rain", "vignette-pulse"],
          actors: [
            { cast: "lead", action: "run", from: [-1.4, 0.4], to: [1.2, 0.4], expression: "scared", at: "center" },
          ],
        },
      ],
    };
  }

  if (template === "action") {
    return {
      ...base,
      mood: pickValid(manifest, "moods", ["urgent", "tense", "dread"], "tense"),
      music: { mood: "dread", level: 0.16, hushPauseSec: 0.8 },
      shots: [
        {
          id: "s1",
          key: "b1",
          t: "หลบให้ทันนะ [ระวัง] ด้านหน้า!",
          pause: 0.2,
          scene: "alley",
          lighting: pickValid(manifest, "lighting", ["noir_rim", "neon-rim", "streetlight"], "neon-rim"),
          camera: camWide,
          effects: ["rain"],
          actors: [
            { cast: "lead", action: "throw_at", target: "partner", hold: "frying_pan", at: "left" },
            { cast: "partner", pose: "sneak", expression: "surprised", at: "right" },
          ],
        },
        {
          id: "s2",
          key: "b2",
          t: "ดาบไทย [ปะทะไฟแลบ] กลางถนน!",
          pause: 0.2,
          scene: "isaan_road",
          lighting: "sunset",
          camera: camWide,
          effects: ["speed-lines"],
          actors: [
            { cast: "lead", action: "sword_clash", hold: "thai_sword", target: "partner", at: "left" },
            { cast: "partner", action: "sword_clash", hold: "thai_sword", target: "lead", at: "right" },
          ],
        },
        {
          id: "s3",
          key: "b3",
          t: "ปิดฉากด้วย [พลังยันต์] กระเด็นเต็มแรง!",
          pause: 0.25,
          scene: "haunted_corridor",
          lighting: "neon-rim",
          camera: camPull,
          effects: ["embers"],
          actors: [
            { cast: "lead", action: "cast_spell", hold: "wooden_staff", target: "partner", at: "left" },
            { cast: "partner", action: "knockback", target: "lead", actionStart: 0.45, actionEnd: 0.95, at: "right" },
          ],
        },
      ],
    };
  }

  if (template === "explainer") {
    return {
      ...base,
      mood: pickValid(manifest, "moods", ["warm", "calm", "playful"], "warm"),
      voice: { provider: "kokoro", id: "f_young_bright", rateCharsPerSec: 14.4, pitch: "+0Hz" },
      music: { mood: "calm", level: 0.15, hushPauseSec: 1.5 },
      cast: {
        host: { character: "char_mint@1.0.0", outfit: "outfit_barista@1.0.0" },
      },
      shots: [
        {
          id: "s1",
          key: "b1",
          t: "รู้ไหมว่ากาแฟแก้วละ [65 บาท] ครบปีเป็นเงินเท่าไหร่คะ",
          say: "รู้ไหมว่ากาแฟแก้วละ หกสิบห้าบาท ครบปีเป็นเงินเท่าไหร่คะ",
          pause: 0.25,
          scene: "cafe_shop",
          lighting: pickValid(manifest, "lighting", ["warm_desk", "studio-key"], "studio-key"),
          camera: camPush,
          ...(style === "2d-sketch"
            ? {
                chips: [
                  { text: "กาแฟวันละ [65 บาท]", atProgress: 0.05 },
                  { text: "คำนวณ 365 วัน", small: true, atProgress: 0.25 },
                ],
              }
            : {}),
          actors: [
            { cast: "host", pose: "pointing", expression: "curious", hold: "coffee_cup", at: "center" },
          ],
        },
        {
          id: "s2",
          key: "b2",
          t: "รวมทั้งปีทะลุ [23,725 บาท] เลยทีเดียวค่ะ!",
          say: "รวมทั้งปีทะลุ สองหมื่นสามพันเจ็ดร้อยยี่สิบห้าบาท เลยทีเดียวค่ะ",
          pause: 0.25,
          scene: "cafe_shop",
          lighting: pickValid(manifest, "lighting", ["studio-key", "warm_desk"], "studio-key"),
          camera: camClose,
          sfx: "ding@0.3",
          ...(style === "2d-sketch"
            ? {
                counter: { from: 0, to: 23725, prefix: "฿", suffix: " / ปี", atProgress: 0.15, dur: 1.2, y: 520 },
              }
            : {}),
          actors: [
            { cast: "host", pose: "shocked", expression: "surprised", indicator: "exclamation", at: "center" },
          ],
        },
        {
          id: "s3",
          key: "b3",
          t: "แค่ลดครึ่งหนึ่งก็ [เก็บเงิน] ได้เป็นหมื่นแล้วค่ะ",
          pause: 0.25,
          scene: "cafe_shop",
          lighting: pickValid(manifest, "lighting", ["warm_desk", "studio-key"], "studio-key"),
          camera: camPull,
          effects: ["sparkles"],
          actors: [
            { cast: "host", pose: "cheering", expression: "happy", at: "center" },
          ],
        },
      ],
    };
  }

  if (template === "cinematic_story") {
    const is2din3d = style === "2din3dland";
    const campLighting = pickValid(manifest, "lighting", ["campfire-moon", "moonlight", "flicker", "candle"], "moonlight");
    const shockExpr = pickValid(manifest, "expressions", ["shock", "surprised"], "surprised");
    const campStaging = is2din3d || (Array.isArray(manifest?.stagingPresets) && manifest.stagingPresets.includes("ots_dialogue"))
      ? "ots_dialogue"
      : "dialogue";
    return {
      ...base,
      mood: pickValid(manifest, "moods", ["dread", "tense", "horror"], "dread"),
      narrativeMode: "story",
      subtitleStyle: "viral-pop",
      voice: { provider: "kokoro", id: "m_mid_warm", rateCharsPerSec: 13.8, pitch: "+0Hz" },
      music: { mood: "dread", level: 0.16, hushPauseSec: 1.5 },
      shots: [
        {
          id: "s1",
          key: "b1",
          t: "คืนนั้นรอบกองไฟ... ไม่มีใครกล้า [ขยับ] แม้แต่คนเดียว",
          pause: 0.35,
          scene: "forest_camp",
          lighting: campLighting,
          camera: camWide,
          effects: ["fog-heavy", "embers"],
          actors: [
            { cast: "lead", expression: "scared", indicator: "gloom_lines", at: "left" },
            { cast: "partner", expression: "scared", indicator: "sweat_drops", shoulderShrug: 0.5, at: "right" },
          ],
        },
        {
          id: "s2",
          key: "b2",
          t: "ได้ยินไหม... เสียงกิ่งไม้หักอยู่ [ข้างหลัง] เต็นท์เรา!",
          pause: 0.3,
          scene: "forest_camp",
          lighting: campLighting,
          staging: campStaging,
          camera: pickValid(manifest, "cameras", ["ots-foreground-left", "over-shoulder-left", "close-left"], "close-left"),
          cameraBeats: [
            {
              at: 0.55,
              camera: pickValid(manifest, "cameras", ["ots-foreground-right", "over-shoulder-right", "close-right"], "close-right"),
              cut: true,
            },
          ],
          actors: [
            { cast: "lead", expression: "scared", indicator: "sweat_drops", shoulderShrug: 0.5, at: "left" },
            { cast: "partner", expression: "neutral", ...(is2din3d ? { facing: "back-3q" } : {}), at: "right" },
          ],
        },
        {
          id: "s3",
          key: "b3",
          t: "อย่าไปดูนะ... เงานั้นมันกำลัง [หันมา] ทางนี้!",
          pause: 0.4,
          scene: "forest_camp",
          lighting: campLighting,
          camera: pickValid(manifest, "cameras", ["dutch-left", "extreme-close-up", "jolt"], "jolt"),
          effects: ["vignette-pulse"],
          actors: [
            { cast: "partner", expression: "angry", indicator: "anger_vein", leanDeg: 8, at: "right" },
            { cast: "lead", expression: shockExpr, indicator: "shock_lines", at: "left" },
          ],
        },
      ],
    };
  }

  // template === "street_race"
  return {
    ...base,
    mood: pickValid(manifest, "moods", ["urgent", "warm", "tense"], "urgent"),
    music: { mood: "playful", level: 0.16, hushPauseSec: 0.8 },
    shots: [
      {
        id: "s1",
        key: "b1",
        t: "คืนนี้เจอกันบน [ถนนสายอีสาน] พร้อมซิ่ง!",
        pause: 0.2,
        scene: "isaan_road",
        lighting: "sunset",
        camera: camWide,
        props: [
          { id: "moto1", type: "dek_waen_moto", at: "left", layer: "midground" },
          { id: "car1", type: "civic_car", at: "right", layer: "midground" },
        ],
        actors: [
          { cast: "lead", pose: "arms_crossed", expression: "smug", at: "left" },
          { cast: "partner", pose: "pointing", expression: "happy", at: "right" },
        ],
      },
      {
        id: "s2",
        key: "b2",
        t: "บิดคันเร่ง [ออกตัวพุ่ง] ทะลุเส้นทาง!",
        pause: 0.15,
        scene: "isaan_road",
        lighting: "sunset",
        camera: camPush,
        effects: ["speed-lines", "smoke-exhaust"],
        props: [{ id: "moto1", type: "dek_waen_moto", at: "left", layer: "midground" }],
        actors: [
          {
            cast: "lead",
            action: "ride_moto",
            target: "moto1",
            from: [-1.8, 0.5],
            to: [1.6, 0.5],
            at: "center",
          },
        ],
      },
      {
        id: "s3",
        key: "b3",
        t: "เก๋งซิ่งไล่จี้ [แซงโค้ง] วินาทีสุดท้าย!",
        pause: 0.15,
        scene: "isaan_road",
        lighting: pickValid(manifest, "lighting", ["neon-rim", "sunset"], "sunset"),
        camera: camWide,
        effects: ["speed-lines"],
        props: [{ id: "car1", type: "civic_car", at: "left", layer: "midground" }],
        actors: [
          {
            cast: "partner",
            action: "drive_car",
            target: "car1",
            from: [-1.8, 0.6],
            to: [1.6, 0.6],
            at: "center",
          },
        ],
      },
    ],
  };
}
