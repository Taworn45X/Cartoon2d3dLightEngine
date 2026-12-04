use fframes::{Frame, Svgr, svgr};

use crate::schema::{ActiveShot, PropSpec, Storyboard};

struct SketchPalette {
    bg: &'static str,
    paper_grid: &'static str,
    ink: &'static str,
    accent: &'static str,
    soft_fill: &'static str,
}

fn palette_for_mood(mood: &str) -> SketchPalette {
    match mood {
        "dread" | "dark" | "tense" | "urgent" => SketchPalette {
            bg: "#ECE8DF",
            paper_grid: "#D7D1C5",
            ink: "#16181D",
            accent: "#B91C1C",
            soft_fill: "#DDD6C8",
        },
        "calm" | "hollow" => SketchPalette {
            bg: "#F3F6FA",
            paper_grid: "#DCE4EF",
            ink: "#1E293B",
            accent: "#2563EB",
            soft_fill: "#E2E8F0",
        },
        "playful" | "energetic" => SketchPalette {
            bg: "#FFFBEB",
            paper_grid: "#FDE68A",
            ink: "#1F2937",
            accent: "#EA580C",
            soft_fill: "#FEF3C7",
        },
        _ => SketchPalette {
            // "warm" | "curious" | default
            bg: "#FAF6EE",
            paper_grid: "#E8E0D0",
            ink: "#1E2430",
            accent: "#D9534F",
            soft_fill: "#EFE8D8",
        },
    }
}

/// Computes a pure camera SVG transform `(scale, tx, ty)` around the center `(540, 860)`.
fn camera_transform(camera: &str, p: f64, time_sec: f64) -> String {
    let ease = 1.0 - (1.0 - p).powi(3);
    let (scale, tx, ty) = match camera {
        "slow-push" => (1.0 + 0.12 * ease, 0.0, -20.0 * ease),
        "pull-back" => (1.14 - 0.14 * ease, 0.0, 20.0 * (1.0 - ease)),
        "jolt" => {
            let decay = (-p * 8.0).exp();
            let jx = (time_sec * 48.0).sin() * 14.0 * decay;
            let jy = (time_sec * 61.0).cos() * 10.0 * decay;
            (1.04, jx, jy)
        }
        "orbit" => {
            let ox = (p * std::f64::consts::TAU).sin() * 26.0;
            let oy = (p * std::f64::consts::TAU).cos() * 10.0;
            (1.05, ox, oy)
        }
        "pan-left" => (1.06, 48.0 * (1.0 - ease) - 24.0, 0.0),
        "pan-right" => (1.06, -48.0 * (1.0 - ease) + 24.0, 0.0),
        _ => (1.0, 0.0, 0.0),
    };

    format!(
        "translate(540 860) translate({tx:.2} {ty:.2}) scale({scale:.4}) translate(-540 -860)"
    )
}

fn anchor_x(at: &str) -> f64 {
    match at {
        "left" => 300.0,
        "right" => 780.0,
        _ => 540.0,
    }
}

fn render_character_face<'a>(pose: &str, pal: &SketchPalette, time_sec: f64) -> Svgr<'a> {
    let blink_cycle = time_sec % 3.2;
    let is_blinking = blink_cycle > 3.04;

    let eyes: Svgr<'a> = if is_blinking {
        svgr!(
            <g stroke={pal.ink} stroke-width="5" stroke-linecap="round" fill="none">
                <path d="M -22 -180 Q -14 -173 -6 -180" />
                <path d="M 6 -180 Q 14 -173 22 -180" />
            </g>
        )
    } else if pose == "shocked" {
        svgr!(
            <g>
                <circle cx="-14" cy="-181" r="8" fill={pal.bg} stroke={pal.ink} stroke-width="4" />
                <circle cx="14" cy="-181" r="8" fill={pal.bg} stroke={pal.ink} stroke-width="4" />
                <circle cx="-14" cy="-181" r="3" fill={pal.ink} stroke="none" />
                <circle cx="14" cy="-181" r="3" fill={pal.ink} stroke="none" />
            </g>
        )
    } else if pose == "thinking" {
        svgr!(
            <g fill={pal.ink} stroke="none">
                <circle cx="-11" cy="-184" r="4.5" />
                <circle cx="17" cy="-184" r="4.5" />
            </g>
        )
    } else {
        svgr!(
            <g fill={pal.ink} stroke="none">
                <circle cx="-14" cy="-180" r="4.5" />
                <circle cx="14" cy="-180" r="4.5" />
            </g>
        )
    };

    let brows: Svgr<'a> = match pose {
        "shocked" => svgr!(
            <g stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none">
                <path d="M -24 -198 Q -14 -208 -4 -198" />
                <path d="M 4 -198 Q 14 -208 24 -198" />
            </g>
        ),
        "thinking" => svgr!(
            <g stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none">
                <path d="M -24 -193 L -6 -192" />
                <path d="M 6 -198 Q 14 -205 24 -196" />
            </g>
        ),
        "shrug" => svgr!(
            <g stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none">
                <path d="M -24 -192 L -6 -198" />
                <path d="M 6 -198 L 24 -192" />
            </g>
        ),
        "pointing" | "waving" => svgr!(
            <g stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none">
                <path d="M -22 -195 Q -14 -201 -6 -195" />
                <path d="M 6 -195 Q 14 -201 22 -195" />
            </g>
        ),
        _ => svgr!(
            <g stroke={pal.ink} stroke-width="4" stroke-linecap="round" fill="none">
                <path d="M -22 -193 L -7 -193" />
                <path d="M 7 -193 L 22 -193" />
            </g>
        ),
    };

    let mouth: Svgr<'a> = match pose {
        "shocked" => svgr!(
            <ellipse cx="0" cy="-153" rx="9" ry="11" fill={pal.accent} stroke={pal.ink} stroke-width="4" />
        ),
        "thinking" => svgr!(
            <path d="M -9 -154 Q 0 -158 10 -153" stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none" />
        ),
        "shrug" => svgr!(
            <path d="M -12 -154 Q 0 -150 12 -156" stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none" />
        ),
        "waving" | "pointing" => svgr!(
            <path d="M -15 -158 Q 0 -142 15 -158" stroke={pal.ink} stroke-width="5" stroke-linecap="round" fill="none" />
        ),
        _ => svgr!(
            <path d="M -12 -157 Q 0 -147 12 -157" stroke={pal.ink} stroke-width="4.5" stroke-linecap="round" fill="none" />
        ),
    };

    let pose_fx: Svgr<'a> = match pose {
        "shocked" => svgr!(
            <g stroke={pal.accent} stroke-width="4.5" stroke-linecap="round">
                <line x1="-58" y1="-206" x2="-74" y2="-220" />
                <line x1="58" y1="-206" x2="74" y2="-220" />
                <line x1="0" y1="-234" x2="0" y2="-254" />
            </g>
        ),
        "thinking" => svgr!(
            <g fill={pal.soft_fill} stroke={pal.ink} stroke-width="3.5">
                <circle cx="48" cy="-224" r="5" />
                <circle cx="64" cy="-242" r="8" />
                <circle cx="84" cy="-264" r="12" />
            </g>
        ),
        _ => Svgr::empty(),
    };

    svgr!(
        <g>
            <circle cx="0" cy="-175" r="44" fill={pal.bg} stroke={pal.ink} stroke-width="7" />
            <path d="M -16 -217 Q -4 -235 8 -219 Q 18 -232 24 -213" fill="none" stroke={pal.ink} stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
            {brows}
            {eyes}
            {mouth}
            {pose_fx}
        </g>
    )
}

fn render_character_rig<'a>(
    xform: String,
    pose: &str,
    pal: &SketchPalette,
    time_sec: f64,
) -> Svgr<'a> {
    let head_tilt = match pose {
        "thinking" => -7.0,
        "shrug" => 8.0,
        "pointing" => 4.0,
        _ => 0.0,
    };
    let head_xform = format!("rotate({head_tilt:.1} 0 -130)");

    let stride = (time_sec * 5.0).sin();
    let wave = (time_sec * 6.5).sin() * 18.0;
    let idle_breathe = (time_sec * 2.2).sin() * 3.0;

    // Arm joints: (l_elbow, l_hand, r_elbow, r_hand)
    let (le_x, le_y, lh_x, lh_y, re_x, re_y, rh_x, rh_y) = match pose {
        "pointing" => (-46.0, -56.0, -24.0, -16.0, 52.0, -96.0, 102.0, -112.0),
        "thinking" => (-42.0, -56.0, 16.0, -52.0, 38.0, -64.0, 12.0, -132.0),
        "shocked" => (-66.0, -116.0, -86.0, -162.0, 66.0, -116.0, 86.0, -162.0),
        "shrug" => (-50.0, -62.0, -82.0, -90.0, 50.0, -62.0, 82.0, -90.0),
        "walking" => (
            -38.0 - stride * 18.0,
            -52.0,
            -48.0 - stride * 30.0,
            -10.0,
            38.0 + stride * 18.0,
            -52.0,
            48.0 + stride * 30.0,
            -10.0,
        ),
        "sitting" => (-44.0, -56.0, -22.0, -18.0, 44.0, -56.0, 22.0, -18.0),
        "waving" => (
            -42.0,
            -52.0,
            -54.0,
            -12.0,
            56.0,
            -124.0,
            78.0 + wave,
            -182.0,
        ),
        _ => (
            -42.0,
            -54.0 + idle_breathe,
            -54.0,
            -14.0 + idle_breathe,
            42.0,
            -54.0 + idle_breathe,
            54.0,
            -14.0 + idle_breathe,
        ),
    };

    // Leg joints: (l_knee, l_foot, r_knee, r_foot)
    let (lk_x, lk_y, lf_x, lf_y, rk_x, rk_y, rf_x, rf_y) = match pose {
        "walking" => (
            -22.0 + stride * 20.0,
            84.0,
            -34.0 + stride * 36.0,
            152.0 - (stride.max(0.0)) * 12.0,
            22.0 - stride * 20.0,
            84.0,
            34.0 - stride * 36.0,
            152.0 - ((-stride).max(0.0)) * 12.0,
        ),
        "sitting" => (-36.0, 48.0, -40.0, 128.0, 36.0, 48.0, 40.0, 128.0),
        "shocked" => (-34.0, 82.0, -52.0, 148.0, 34.0, 82.0, 52.0, 148.0),
        _ => (-24.0, 86.0, -34.0, 154.0, 24.0, 86.0, 34.0, 154.0),
    };

    let l_arm_path = format!("M -22 -102 L {le_x:.1} {le_y:.1} L {lh_x:.1} {lh_y:.1}");
    let r_arm_path = format!("M 22 -102 L {re_x:.1} {re_y:.1} L {rh_x:.1} {rh_y:.1}");
    let l_leg_path = format!("M -16 18 L {lk_x:.1} {lk_y:.1} L {lf_x:.1} {lf_y:.1}");
    let r_leg_path = format!("M 16 18 L {rk_x:.1} {rk_y:.1} L {rf_x:.1} {rf_y:.1}");
    let l_foot_path = format!("M {lf_x:.1} {lf_y:.1} L {:.1} {lf_y:.1}", lf_x - 16.0);
    let r_foot_path = format!("M {rf_x:.1} {rf_y:.1} L {:.1} {rf_y:.1}", rf_x + 16.0);
    let lh_cx = format!("{lh_x:.1}");
    let lh_cy = format!("{lh_y:.1}");
    let rh_cx = format!("{rh_x:.1}");
    let rh_cy = format!("{rh_y:.1}");

    let face = render_character_face(pose, pal, time_sec);

    svgr!(
        <g transform={xform} stroke-linecap="round" stroke-linejoin="round">
            <path d={l_leg_path} stroke={pal.ink} stroke-width="8" fill="none" />
            <path d={r_leg_path} stroke={pal.ink} stroke-width="8" fill="none" />
            <path d={l_foot_path} stroke={pal.ink} stroke-width="9" fill="none" />
            <path d={r_foot_path} stroke={pal.ink} stroke-width="9" fill="none" />
            <path d="M -26 -110 Q 0 -118 26 -110 L 30 16 Q 0 26 -30 16 Z" fill={pal.soft_fill} stroke={pal.ink} stroke-width="7" />
            <line x1="0" y1="-108" x2="0" y2="-62" stroke={pal.accent} stroke-width="5" />
            <path d={l_arm_path} stroke={pal.ink} stroke-width="7" fill="none" />
            <path d={r_arm_path} stroke={pal.ink} stroke-width="7" fill="none" />
            <circle cx={lh_cx} cy={lh_cy} r="8" fill={pal.bg} stroke={pal.ink} stroke-width="5" />
            <circle cx={rh_cx} cy={rh_cy} r="8" fill={pal.bg} stroke={pal.ink} stroke-width="5" />
            <line x1="0" y1="-132" x2="0" y2="-112" stroke={pal.ink} stroke-width="7" />
            <g transform={head_xform}>
                {face}
            </g>
        </g>
    )
}

fn render_prop<'a>(prop: &PropSpec, pal: &SketchPalette, pose: &str, time_sec: f64) -> Svgr<'a> {
    let cx = anchor_x(&prop.at);
    let cy = 960.0;
    let s = prop.scale.clamp(0.3, 2.5);
    let bob = (time_sec * 2.4).sin() * 4.0;
    let xform = format!("translate({cx:.1} {:.1}) scale({s:.3})", cy + bob);

    match prop.prop_type.as_str() {
        "person" | "character" | "stickman" => render_character_rig(xform, pose, pal, time_sec),
        "desk" | "table" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
                <rect x="-155" y="18" width="310" height="24" rx="6" fill={pal.soft_fill} />
                <rect x="44" y="42" width="88" height="64" rx="4" fill={pal.bg} stroke-width="5" />
                <line x1="72" y1="68" x2="104" y2="68" stroke={pal.accent} stroke-width="5" />
                <line x1="-126" y1="42" x2="-126" y2="160" />
                <line x1="126" y1="42" x2="126" y2="160" />
            </g>
        ),
        "chair" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="-56" y="-120" width="112" height="92" rx="12" fill={pal.soft_fill} />
                <line x1="-38" y1="-28" x2="-38" y2="12" />
                <line x1="38" y1="-28" x2="38" y2="12" />
                <rect x="-66" y="12" width="132" height="22" rx="8" fill={pal.bg} />
                <line x1="0" y1="34" x2="0" y2="126" />
                <line x1="-54" y1="138" x2="54" y2="138" />
                <circle cx="-54" cy="146" r="8" fill={pal.accent} stroke-width="4" />
                <circle cx="54" cy="146" r="8" fill={pal.accent} stroke-width="4" />
            </g>
        ),
        "laptop" | "screen" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
                <rect x="-82" y="-96" width="164" height="108" rx="10" fill={pal.bg} />
                <rect x="-68" y="-82" width="136" height="80" rx="4" fill={pal.soft_fill} stroke="none" />
                <line x1="-48" y1="-54" x2="38" y2="-54" stroke={pal.accent} stroke-width="5" />
                <line x1="-48" y1="-34" x2="20" y2="-34" stroke={pal.ink} stroke-width="4" />
                <line x1="-48" y1="-16" x2="48" y2="-16" stroke={pal.ink} stroke-width="4" />
                <polygon points="-92,12 92,12 114,38 -114,38" fill={pal.soft_fill} />
                <line x1="-26" y1="26" x2="26" y2="26" stroke-width="4" />
            </g>
        ),
        "phone" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="-54" y="-110" width="108" height="196" rx="18" fill={pal.bg} />
                <rect x="-42" y="-88" width="84" height="146" rx="6" fill={pal.soft_fill} stroke-width="4" />
                <line x1="-18" y1="-98" x2="18" y2="-98" stroke-width="4" />
                <rect x="-28" y="-68" width="56" height="32" rx="6" fill={pal.accent} stroke="none" />
                <line x1="-28" y1="-16" x2="28" y2="-16" stroke-width="4" />
                <line x1="-28" y1="6" x2="14" y2="6" stroke-width="4" />
                <circle cx="0" cy="70" r="7" fill={pal.ink} stroke="none" />
            </g>
        ),
        "clock" => {
            let angle = (time_sec * 60.0) % 360.0;
            let hand_rot = format!("rotate({angle:.1} 0 -80)");
            svgr!(
                <g transform={xform} stroke={pal.ink} stroke-width="7" stroke-linecap="round" fill={pal.bg}>
                    <circle cx="0" cy="-80" r="72" />
                    <circle cx="0" cy="-80" r="58" fill={pal.soft_fill} stroke="none" />
                    <line x1="0" y1="-142" x2="0" y2="-130" stroke-width="5" />
                    <line x1="0" y1="-30" x2="0" y2="-18" stroke-width="5" />
                    <line x1="-62" y1="-80" x2="-50" y2="-80" stroke-width="5" />
                    <line x1="50" y1="-80" x2="62" y2="-80" stroke-width="5" />
                    <line x1="0" y1="-80" x2="0" y2="-122" stroke={pal.accent} stroke-width="5.5" transform={hand_rot} />
                    <line x1="0" y1="-80" x2="34" y2="-80" stroke-width="6" />
                    <circle cx="0" cy="-80" r="6" fill={pal.ink} />
                </g>
            )
        }
        "chart" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6" stroke-linecap="round" stroke-linejoin="round">
                <rect x="-112" y="-128" width="224" height="168" rx="10" fill={pal.bg} />
                <line x1="-82" y1="12" x2="88" y2="12" />
                <line x1="-82" y1="-98" x2="-82" y2="12" />
                <rect x="-64" y="-34" width="26" height="46" fill={pal.soft_fill} />
                <rect x="-24" y="-58" width="26" height="70" fill={pal.soft_fill} />
                <rect x="16" y="-82" width="26" height="94" fill={pal.accent} />
                <rect x="56" y="-102" width="26" height="114" fill={pal.accent} />
                <path d="M -60 -46 L -12 -68 L 28 -90 L 76 -112" fill="none" stroke={pal.ink} stroke-width="5" />
            </g>
        ),
        "jar" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="-46" y="-114" width="92" height="24" rx="6" fill={pal.accent} />
                <path d="M -38 -90 L -64 -58 L -64 68 Q -64 88 -42 88 L 42 88 Q 64 88 64 68 L 64 -58 L 38 -90 Z" fill={pal.bg} />
                <rect x="-46" y="-20" width="92" height="58" rx="6" fill={pal.soft_fill} stroke-width="4" />
                <line x1="-26" y1="2" x2="26" y2="2" stroke={pal.accent} stroke-width="5" />
                <line x1="-20" y1="20" x2="20" y2="20" stroke-width="4" />
                <circle cx="-24" cy="64" r="10" fill={pal.accent} stroke-width="4" />
                <circle cx="8" cy="66" r="10" fill={pal.soft_fill} stroke-width="4" />
            </g>
        ),
        "coin" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="0" cy="-40" r="68" fill="#FDE047" />
                <circle cx="0" cy="-40" r="52" fill={pal.soft_fill} stroke-width="4" stroke-dasharray="10 6" />
                <path d="M 0 -70 L 0 -10 M -18 -56 Q 0 -68 18 -56 Q 18 -42 0 -40 Q -18 -38 -18 -24 Q 0 -12 18 -24" fill="none" stroke={pal.accent} stroke-width="6" />
            </g>
        ),
        "book" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -78 -98 L 62 -98 Q 80 -98 80 -80 L 80 68 Q 80 86 62 86 L -78 86 Z" fill={pal.accent} />
                <rect x="-78" y="-98" width="26" height="184" fill={pal.soft_fill} />
                <rect x="-32" y="-66" width="84" height="44" rx="4" fill={pal.bg} stroke-width="4" />
                <line x1="-18" y1="-48" x2="38" y2="-48" stroke-width="4" />
                <line x1="-18" y1="-34" x2="24" y2="-34" stroke-width="4" />
                <polygon points="28,86 28,122 42,110 56,122 56,86" fill="#FDE047" stroke-width="4.5" />
            </g>
        ),
        "house" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <rect x="44" y="-146" width="28" height="58" fill={pal.soft_fill} />
                <polygon points="-122,-42 0,-152 122,-42" fill={pal.accent} />
                <rect x="-96" y="-42" width="192" height="146" fill={pal.bg} />
                <rect x="-24" y="18" width="48" height="86" rx="4" fill={pal.soft_fill} />
                <circle cx="12" cy="64" r="4" fill={pal.ink} stroke="none" />
                <rect x="-72" y="-14" width="34" height="34" fill={pal.soft_fill} stroke-width="4.5" />
                <rect x="38" y="-14" width="34" height="34" fill={pal.soft_fill} stroke-width="4.5" />
            </g>
        ),
        "tree" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -16 120 L -10 -24 L 10 -24 L 16 120 Z" fill={pal.soft_fill} />
                <circle cx="-42" cy="-54" r="52" fill={pal.bg} />
                <circle cx="42" cy="-54" r="52" fill={pal.bg} />
                <circle cx="0" cy="-108" r="62" fill={pal.soft_fill} />
                <line x1="0" y1="-24" x2="-24" y2="-52" stroke-width="5" />
                <line x1="0" y1="-34" x2="24" y2="-60" stroke-width="5" />
            </g>
        ),
        "door" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="7" stroke-linejoin="round">
                <rect x="-76" y="-190" width="152" height="320" rx="4" fill={pal.soft_fill} />
                <rect x="-56" y="-165" width="112" height="110" fill={pal.bg} stroke-width="4" />
                <rect x="-56" y="-32" width="112" height="132" fill={pal.bg} stroke-width="4" />
                <circle cx="48" cy="-16" r="8" fill={pal.accent} stroke="none" />
            </g>
        ),
        "car" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -108 -18 L -72 -78 L 54 -78 L 96 -18 Z" fill={pal.bg} />
                <rect x="-142" y="-18" width="284" height="68" rx="18" fill={pal.accent} />
                <polygon points="-64,-24 -44,-66 -6,-66 -6,-24" fill={pal.soft_fill} stroke-width="4.5" />
                <polygon points="8,-24 8,-66 44,-66 76,-24" fill={pal.soft_fill} stroke-width="4.5" />
                <circle cx="128" cy="12" r="10" fill="#FDE047" stroke-width="4" />
                <circle cx="-78" cy="54" r="30" fill={pal.bg} />
                <circle cx="-78" cy="54" r="12" fill={pal.ink} stroke="none" />
                <circle cx="78" cy="54" r="30" fill={pal.bg} />
                <circle cx="78" cy="54" r="12" fill={pal.ink} stroke="none" />
            </g>
        ),
        "arrow" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -110 -30 L 30 -30 L 30 -72 L 118 -10 L 30 52 L 30 10 L -110 10 Z" fill={pal.accent} />
            </g>
        ),
        "speech_bubble" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <path d="M -112 -118 L 112 -118 Q 134 -118 134 -96 L 134 10 Q 134 32 112 32 L -26 32 L -74 74 L -64 32 L -112 32 Q -134 32 -134 10 L -134 -96 Q -134 -118 -112 -118 Z" fill={pal.bg} />
                <line x1="-88" y1="-68" x2="88" y2="-68" stroke={pal.accent} stroke-width="6" />
                <line x1="-88" y1="-36" x2="62" y2="-36" stroke-width="5" />
                <line x1="-88" y1="-6" x2="24" y2="-6" stroke-width="5" />
            </g>
        ),
        "lightbulb" | "bulb" | "lamp" | "light" => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round">
                <line x1="0" y1="-196" x2="0" y2="-168" stroke={pal.accent} />
                <line x1="-76" y1="-158" x2="-56" y2="-138" stroke={pal.accent} />
                <line x1="76" y1="-158" x2="56" y2="-138" stroke={pal.accent} />
                <line x1="-96" y1="-94" x2="-68" y2="-94" stroke={pal.accent} />
                <line x1="68" y1="-94" x2="96" y2="-94" stroke={pal.accent} />
                <path d="M -52 -94 A 52 52 0 1 1 52 -94 Q 52 -54 28 -32 L 28 -4 L -28 -4 L -28 -32 Q -52 -54 -52 -94 Z" fill="#FDE047" />
                <path d="M -16 -64 Q 0 -86 16 -64" fill="none" stroke-width="5" />
                <rect x="-26" y="-4" width="52" height="18" rx="4" fill={pal.soft_fill} />
                <rect x="-20" y="14" width="40" height="16" rx="4" fill={pal.soft_fill} />
            </g>
        ),
        _ => svgr!(
            <g transform={xform} stroke={pal.ink} stroke-width="6" stroke-linejoin="round">
                <rect x="-64" y="-64" width="128" height="128" rx="14" fill={pal.soft_fill} />
                <line x1="-38" y1="0" x2="38" y2="0" stroke={pal.accent} stroke-width="6" />
                <line x1="0" y1="-38" x2="0" y2="38" stroke={pal.accent} stroke-width="6" />
            </g>
        ),
    }
}

/// Renders scene backdrops while keeping `y: 1210..1520` completely clean for Thai subtitles.
fn render_backdrop<'a>(scene: &str, pal: &SketchPalette) -> Svgr<'a> {
    match scene {
        "blank" => svgr!(
            <g stroke={pal.paper_grid} stroke-width="2" fill="none">
                <rect x="72" y="180" width="936" height="960" rx="16" stroke-dasharray="10 14" />
            </g>
        ),
        "desk" => svgr!(
            <g stroke={pal.paper_grid} stroke-width="3" fill="none">
                <line x1="0" y1="1120" x2="1080" y2="1120" stroke={pal.ink} stroke-width="5" />
                <rect x="640" y="280" width="260" height="220" rx="8" stroke={pal.ink} stroke-width="4" fill={pal.soft_fill} opacity="0.55" />
                <line x1="770" y1="280" x2="770" y2="500" stroke={pal.ink} stroke-width="3" />
                <line x1="640" y1="390" x2="900" y2="390" stroke={pal.ink} stroke-width="3" />
                <rect x="140" y="340" width="180" height="130" rx="6" stroke={pal.ink} stroke-width="3.5" fill={pal.bg} />
            </g>
        ),
        "whiteboard" => svgr!(
            <g fill="none">
                <rect x="96" y="210" width="888" height="580" rx="14" fill={pal.bg} stroke={pal.ink} stroke-width="6" />
                <rect x="116" y="230" width="848" height="540" rx="8" fill={pal.soft_fill} opacity="0.35" stroke={pal.paper_grid} stroke-width="2" />
                <rect x="340" y="790" width="400" height="18" rx="4" fill={pal.soft_fill} stroke={pal.ink} stroke-width="4" />
                <line x1="0" y1="1120" x2="1080" y2="1120" stroke={pal.ink} stroke-width="5" />
            </g>
        ),
        "split" => svgr!(
            <g fill="none">
                <rect x="54" y="210" width="468" height="900" rx="14" fill={pal.soft_fill} opacity="0.35" stroke={pal.paper_grid} stroke-width="3" />
                <rect x="558" y="210" width="468" height="900" rx="14" fill={pal.bg} opacity="0.5" stroke={pal.paper_grid} stroke-width="3" />
                <line x1="540" y1="190" x2="540" y2="1130" stroke={pal.accent} stroke-width="6" stroke-dasharray="18 12" />
                <line x1="0" y1="1120" x2="1080" y2="1120" stroke={pal.ink} stroke-width="5" />
            </g>
        ),
        "street" => svgr!(
            <g fill="none">
                <path d="M 80 860 L 80 540 L 240 540 L 240 860 M 280 860 L 280 420 L 470 420 L 470 860 M 610 860 L 610 470 L 800 470 L 800 860 M 840 860 L 840 560 L 1000 560 L 1000 860" stroke={pal.paper_grid} stroke-width="4" fill={pal.soft_fill} opacity="0.55" />
                <line x1="0" y1="860" x2="1080" y2="860" stroke={pal.ink} stroke-width="4" />
                <line x1="0" y1="1120" x2="1080" y2="1120" stroke={pal.ink} stroke-width="5" />
                <line x1="60" y1="990" x2="1020" y2="990" stroke={pal.accent} stroke-width="5" stroke-dasharray="36 28" />
            </g>
        ),
        "room" => svgr!(
            <g stroke={pal.paper_grid} stroke-width="3" fill="none">
                <line x1="0" y1="1120" x2="1080" y2="1120" stroke={pal.ink} stroke-width="5" />
                <line x1="160" y1="200" x2="160" y2="1120" />
                <line x1="920" y1="200" x2="920" y2="1120" />
                <rect x="240" y="320" width="220" height="250" rx="6" stroke={pal.ink} stroke-width="4" fill={pal.soft_fill} opacity="0.55" />
                <line x1="350" y1="320" x2="350" y2="570" stroke={pal.ink} stroke-width="3" />
                <line x1="240" y1="445" x2="460" y2="445" stroke={pal.ink} stroke-width="3" />
                <rect x="640" y="360" width="180" height="120" rx="4" stroke={pal.ink} stroke-width="3.5" fill={pal.bg} />
            </g>
        ),
        _ => svgr!(
            // "stage" | default
            <g stroke={pal.paper_grid} stroke-width="2.5" fill="none">
                <polygon points="340,160 740,160 940,1120 140,1120" fill={pal.soft_fill} opacity="0.32" stroke="none" />
                <line x1="0" y1="1120" x2="1080" y2="1120" stroke={pal.ink} stroke-width="5" stroke-dasharray="18 10" />
                <circle cx="540" cy="840" r="320" stroke-dasharray="12 14" />
            </g>
        ),
    }
}

/// Renders one `2d-sketch` frame as an `fframes::Svgr` tree.
pub fn render_sketch_frame<'a>(
    storyboard: &Storyboard,
    active: Option<&ActiveShot<'_>>,
    frame: Frame,
) -> Svgr<'a> {
    let pal = palette_for_mood(&storyboard.mood);
    let t = frame.seconds() as f64;
    let wob_seed = format!("{}", 2 + ((t * 6.0).floor() as u32 % 4));

    let (scene_name, camera_name, progress, props_svg) = match active {
        Some(a) => {
            let pose = a.shot.pose.as_deref().unwrap_or("idle");
            let props: Svgr<'a> = a
                .shot
                .props
                .iter()
                .map(|p| render_prop(p, &pal, pose, t))
                .collect();
            (a.shot.scene.as_str(), a.shot.camera.as_str(), a.progress, props)
        }
        None => ("stage", "static", 0.0, Svgr::empty()),
    };

    let cam_xform = camera_transform(camera_name, progress, t);
    let backdrop = render_backdrop(scene_name, &pal);

    svgr!(
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" width="1080" height="1920">
            <defs>
                <filter id="wob" x="-5%" y="-5%" width="110%" height="110%">
                    <feTurbulence type="turbulence" baseFrequency="0.018" numOctaves="2" seed={wob_seed} result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.8" xChannelSelector="R" yChannelSelector="G" />
                </filter>
            </defs>
            <rect x="0" y="0" width="1080" height="1920" fill={pal.bg} />
            <g stroke={pal.paper_grid} stroke-width="1.5" opacity="0.65">
                <line x1="0" y1="480" x2="1080" y2="480" />
                <line x1="0" y1="960" x2="1080" y2="960" />
                <line x1="0" y1="1440" x2="1080" y2="1440" />
                <line x1="270" y1="0" x2="270" y2="1920" />
                <line x1="540" y1="0" x2="540" y2="1920" />
                <line x1="810" y1="0" x2="810" y2="1920" />
            </g>
            <g transform={cam_xform} filter="url(#wob)">
                {backdrop}
                {props_svg}
            </g>
            <rect x="36" y="36" width="1008" height="1848" rx="18" fill="none" stroke={pal.ink} stroke-width="4" opacity="0.18" />
        </svg>
    )
}
