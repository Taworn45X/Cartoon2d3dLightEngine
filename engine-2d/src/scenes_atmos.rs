use fframes::{Frame, Svgr, svgr};

use crate::schema::{ActiveShot, PropSpec, Storyboard};

struct AtmosPalette {
    sky_top: &'static str,
    sky_bottom: &'static str,
    rim: &'static str,
    glow: &'static str,
    silhouette: &'static str,
    fog: &'static str,
}

struct LightingState {
    rim: &'static str,
    glow: &'static str,
    glow_opacity: f64,
    flicker_mul: f64,
    beam_opacity: f64,
    mode: &'static str,
}

fn palette_for_mood(mood: &str) -> AtmosPalette {
    match mood {
        "dread" | "horror" => AtmosPalette {
            sky_top: "#05060A",
            sky_bottom: "#14111D",
            rim: "#EF4444",
            glow: "#991B1B",
            silhouette: "#090A0F",
            fog: "#1F1726",
        },
        "hollow" | "cold" => AtmosPalette {
            sky_top: "#060B14",
            sky_bottom: "#111C2E",
            rim: "#38BDF8",
            glow: "#0284C7",
            silhouette: "#080E1A",
            fog: "#1E293B",
        },
        "playful" | "neon" => AtmosPalette {
            sky_top: "#0F0720",
            sky_bottom: "#231042",
            rim: "#F472B6",
            glow: "#A855F7",
            silhouette: "#140B29",
            fog: "#3B1C63",
        },
        _ => AtmosPalette {
            sky_top: "#090D16",
            sky_bottom: "#172033",
            rim: "#60A5FA",
            glow: "#2563EB",
            silhouette: "#0B111E",
            fog: "#1E293B",
        },
    }
}

/// Deterministic pseudo-random hash in `0.0..=1.0` from two integer indices.
fn hash01(a: i32, b: i32) -> f64 {
    let n = (a as f64) * 127.1 + (b as f64) * 311.7;
    (n.sin() * 43758.5453).fract().abs()
}

/// Deterministic flicker modulation in `0.25..=1.0` as a pure function of `t` and `seed`.
pub fn flick(t: f64, seed: f64) -> f64 {
    let w1 = (t * 17.3 + seed * 3.1).sin();
    let w2 = (t * 31.7 + seed * 7.9).cos();
    let w3 = (t * 53.1 + seed * 1.7).sin();
    let raw = 0.5 + 0.25 * w1 + 0.15 * w2 + 0.10 * w3;
    if raw < 0.34 {
        0.25 + (raw * 0.6)
    } else {
        (0.68 + 0.32 * raw).clamp(0.25, 1.0)
    }
}

fn resolve_lighting(
    lighting: Option<&str>,
    pal: &AtmosPalette,
    t: f64,
    in_hush: bool,
) -> LightingState {
    let hush_mul = if in_hush { 0.55 } else { 1.0 };
    match lighting.unwrap_or("moonlight") {
        "flicker" => {
            let f = flick(t, 13.7);
            LightingState {
                rim: pal.rim,
                glow: pal.glow,
                glow_opacity: 0.32 * f * hush_mul,
                flicker_mul: f,
                beam_opacity: 0.22 * f * hush_mul,
                mode: "flicker",
            }
        }
        "candle" => {
            let f = 0.72 + 0.28 * flick(t * 0.65, 5.3);
            LightingState {
                rim: "#FBBF24",
                glow: "#EA580C",
                glow_opacity: 0.34 * f * hush_mul,
                flicker_mul: f,
                beam_opacity: 0.20 * f * hush_mul,
                mode: "candle",
            }
        }
        "neon-rim" => {
            let pulse = 0.85 + 0.15 * (t * 3.0).sin();
            LightingState {
                rim: "#E879F9",
                glow: "#7C3AED",
                glow_opacity: 0.38 * pulse * hush_mul,
                flicker_mul: pulse,
                beam_opacity: 0.24 * pulse * hush_mul,
                mode: "neon-rim",
            }
        }
        "emergency-red" => {
            let alarm = 0.30 + 0.70 * (0.5 + 0.5 * (t * 4.5).sin());
            LightingState {
                rim: "#EF4444",
                glow: "#DC2626",
                glow_opacity: 0.42 * alarm * hush_mul,
                flicker_mul: alarm,
                beam_opacity: 0.28 * alarm * hush_mul,
                mode: "emergency-red",
            }
        }
        "streetlight" => {
            let hum = 0.92 + 0.08 * (t * 6.0).sin();
            LightingState {
                rim: "#FCD34D",
                glow: "#D97706",
                glow_opacity: 0.30 * hum * hush_mul,
                flicker_mul: hum,
                beam_opacity: 0.25 * hum * hush_mul,
                mode: "streetlight",
            }
        }
        _ => {
            let breathe = 0.88 + 0.12 * (t * 1.4).sin();
            LightingState {
                rim: pal.rim,
                glow: pal.glow,
                glow_opacity: 0.26 * breathe * hush_mul,
                flicker_mul: breathe,
                beam_opacity: 0.18 * breathe * hush_mul,
                mode: "moonlight",
            }
        }
    }
}

/// 2.5D perspective projection `(x, y, z) -> (sx, sy, scale)` around vanishing point `(540, 780)`.
pub fn proj(x: f64, y: f64, z: f64) -> (f64, f64, f64) {
    let focal = 620.0;
    let depth = (focal + z).max(80.0);
    let scale = focal / depth;
    let sx = 540.0 + x * scale;
    let sy = 780.0 + y * scale;
    (sx, sy, scale)
}

fn camera_transform(camera: &str, p: f64, time_sec: f64) -> String {
    let ease = 1.0 - (1.0 - p).powi(3);
    let (scale, tx, ty) = match camera {
        "slow-push" => (1.0 + 0.16 * ease, 0.0, -18.0 * ease),
        "pull-back" => (1.18 - 0.18 * ease, 0.0, 18.0 * (1.0 - ease)),
        "jolt" => {
            let decay = (-p * 7.0).exp();
            let jx = (time_sec * 52.0).sin() * 16.0 * decay;
            let jy = (time_sec * 67.0).cos() * 12.0 * decay;
            (1.06, jx, jy)
        }
        "orbit" => {
            let ox = (p * std::f64::consts::TAU).sin() * 30.0;
            let oy = (p * std::f64::consts::TAU).cos() * 12.0;
            (1.08, ox, oy)
        }
        _ => (1.0, 0.0, 0.0),
    };

    format!(
        "translate(540 780) translate({tx:.2} {ty:.2}) scale({scale:.4}) translate(-540 -780)"
    )
}

fn prop_world_x(at: &str) -> f64 {
    match at {
        "left" => -250.0,
        "right" => 250.0,
        _ => 0.0,
    }
}

fn render_character_pose<'a>(
    pose: &str,
    pal: &AtmosPalette,
    light: &LightingState,
    time_sec: f64,
    xform: String,
) -> Svgr<'a> {
    let rim = light.rim;
    let sil = pal.silhouette;
    let sw = format!("{:.2}", 3.2 + 1.2 * light.flicker_mul);

    match pose {
        "pointing" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="190" rx="84" ry="18" fill="#000000" opacity="0.58" />
                <circle cx="0" cy="-162" r="46" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                <path d="M -52 170 L -38 -98 Q 0 -116 38 -98 L 52 170 Z" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                <path d="M 36 -84 L 146 -112 L 142 -94 L 38 -62 Z" fill={sil} stroke={rim} stroke-width={sw} />
                <circle cx="-12" cy="-166" r="4" fill={rim} />
                <circle cx="16" cy="-166" r="4" fill={rim} />
            </g>
        ),
        "thinking" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="190" rx="80" ry="18" fill="#000000" opacity="0.58" />
                <circle cx="-6" cy="-160" r="46" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                <path d="M -52 170 L -40 -96 Q 0 -116 40 -96 L 52 170 Z" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                <path d="M 34 -68 L 54 -116 L 18 -126" fill="none" stroke={rim} stroke-width="8" stroke-linecap="round" stroke-linejoin="round" />
                <circle cx="-18" cy="-164" r="3.5" fill={rim} />
                <circle cx="8" cy="-164" r="3.5" fill={rim} />
            </g>
        ),
        "shocked" => {
            let shake = (time_sec * 24.0).sin() * 2.5;
            let adj = format!("{xform} translate({shake:.1} 0)");
            svgr!(
                <g transform={adj}>
                    <ellipse cx="0" cy="190" rx="92" ry="18" fill="#000000" opacity="0.62" />
                    <circle cx="0" cy="-170" r="48" fill={sil} stroke={rim} stroke-width="4.5" />
                    <path d="M -60 170 L -46 -102 Q 0 -122 46 -102 L 60 170 Z" fill={sil} stroke={rim} stroke-width="4.5" />
                    <path d="M -46 -86 L -88 -146 M 46 -86 L 88 -146" fill="none" stroke={rim} stroke-width="8" stroke-linecap="round" />
                    <circle cx="-15" cy="-174" r="6" fill={rim} />
                    <circle cx="15" cy="-174" r="6" fill={rim} />
                    <ellipse cx="0" cy="-148" rx="8" ry="11" fill={rim} opacity="0.85" />
                </g>
            )
        }
        "walking" => {
            let stride = (time_sec * 5.5).sin() * 26.0;
            let l_leg = format!("M -18 50 L {:.1} 178", -20.0 + stride);
            let r_leg = format!("M 18 50 L {:.1} 178", 20.0 - stride);
            let l_arm = format!("M -38 -82 L {:.1} 12", -52.0 - stride * 0.7);
            let r_arm = format!("M 38 -82 L {:.1} 12", 52.0 + stride * 0.7);
            svgr!(
                <g transform={xform}>
                    <ellipse cx="0" cy="192" rx="86" ry="18" fill="#000000" opacity="0.55" />
                    <path d={l_leg} fill="none" stroke={rim} stroke-width="14" stroke-linecap="round" />
                    <path d={r_leg} fill="none" stroke={rim} stroke-width="14" stroke-linecap="round" />
                    <path d={l_arm} fill="none" stroke={rim} stroke-width="10" stroke-linecap="round" />
                    <path d={r_arm} fill="none" stroke={rim} stroke-width="10" stroke-linecap="round" />
                    <circle cx="0" cy="-160" r="45" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                    <path d="M -42 62 L -36 -96 Q 0 -114 36 -96 L 42 62 Z" fill={sil} stroke={rim} stroke-width={sw} />
                    <circle cx="12" cy="-164" r="4" fill={rim} />
                </g>
            )
        }
        "back-view" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="190" rx="82" ry="18" fill="#000000" opacity="0.6" />
                <circle cx="0" cy="-160" r="48" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                <path d="M -58 170 L -44 -96 Q 0 -122 44 -96 L 58 170 Z" fill={sil} stroke={rim} stroke-width={sw} />
                <path d="M -36 -168 Q 0 -208 36 -168" fill="none" stroke={rim} stroke-width="3" opacity="0.7" />
            </g>
        ),
        _ => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="190" rx="80" ry="18" fill="#000000" opacity="0.55" />
                <circle cx="0" cy="-160" r="48" fill={sil} stroke={rim} stroke-width={sw.clone()} />
                <path d="M -56 170 L -42 -96 Q 0 -116 42 -96 L 56 170 Z" fill={sil} stroke={rim} stroke-width={sw} />
                <circle cx="-14" cy="-164" r="4" fill={rim} />
                <circle cx="14" cy="-164" r="4" fill={rim} />
            </g>
        ),
    }
}

fn render_atmos_prop<'a>(
    prop: &PropSpec,
    pose: &str,
    pal: &AtmosPalette,
    light: &LightingState,
    time_sec: f64,
) -> Svgr<'a> {
    let wx = prop_world_x(&prop.at);
    let (sx, sy, p_scale) = proj(wx, 220.0, 140.0);
    let s = prop.scale.clamp(0.3, 2.5) * p_scale;
    let float_y = if prop.prop_type == "moon" {
        (time_sec * 0.6).sin() * 4.0
    } else {
        (time_sec * 1.8).sin() * 3.0
    };
    let xform = format!("translate({sx:.1} {:.1}) scale({s:.3})", sy + float_y);
    let rim = light.rim;
    let glow = light.glow;
    let sil = pal.silhouette;

    match prop.prop_type.as_str() {
        "person" | "character" | "silhouette" | "figure" => {
            render_character_pose(pose, pal, light, time_sec, xform)
        }
        "door" | "portal" => {
            let slit_op = format!("{:.3}", 0.45 * light.flicker_mul);
            svgr!(
                <g transform={xform}>
                    <rect x="-92" y="-228" width="184" height="404" rx="6" fill={sil} stroke={rim} stroke-width="4" />
                    <rect x="-70" y="-204" width="140" height="360" fill={glow} opacity="0.16" stroke={rim} stroke-width="2" />
                    <rect x="-50" y="-178" width="100" height="120" rx="3" fill={sil} stroke={rim} stroke-width="2" opacity="0.75" />
                    <rect x="-50" y="-32" width="100" height="148" rx="3" fill={sil} stroke={rim} stroke-width="2" opacity="0.75" />
                    <circle cx="0" cy="-120" r="7" fill={glow} stroke={rim} stroke-width="2" />
                    <circle cx="54" cy="-8" r="7" fill={rim} />
                    <polygon points="-76,174 76,174 115,212 -115,212" fill={rim} opacity={slit_op} />
                </g>
            )
        }
        "lamp" | "lantern" | "light" => {
            let pulse = (0.28 + 0.08 * (time_sec * 3.2).sin()) * light.flicker_mul;
            svgr!(
                <g transform={xform}>
                    <polygon points="-32,-65 32,-65 150,230 -150,230" fill={glow} opacity={format!("{:.3}", pulse * 0.65)} />
                    <circle cx="0" cy="-90" r="140" fill={glow} opacity={format!("{pulse:.3}")} />
                    <line x1="0" y1="-260" x2="0" y2="-115" stroke={rim} stroke-width="4" />
                    <polygon points="-42,-65 42,-65 26,-115 -26,-115" fill={sil} stroke={rim} stroke-width="3" />
                    <circle cx="0" cy="-58" r="14" fill={rim} opacity={format!("{:.2}", light.flicker_mul)} />
                </g>
            )
        }
        "tree" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="186" rx="110" ry="20" fill="#000000" opacity="0.55" />
                <path d="M -22 180 L -14 -40 L -64 -110 L -50 -122 L -8 -66 L 2 -140 L 18 -140 L 12 -64 L 62 -118 L 72 -104 L 18 -38 L 26 180 Z" fill={sil} stroke={rim} stroke-width="3" />
                <circle cx="-48" cy="-126" r="58" fill={sil} stroke={rim} stroke-width="2.5" opacity="0.92" />
                <circle cx="48" cy="-118" r="54" fill={sil} stroke={rim} stroke-width="2.5" opacity="0.92" />
                <circle cx="0" cy="-168" r="68" fill={sil} stroke={rim} stroke-width="2.5" opacity="0.95" />
            </g>
        ),
        "building" => svgr!(
            <g transform={xform}>
                <rect x="-110" y="-320" width="220" height="500" fill={sil} stroke={rim} stroke-width="3.5" />
                <rect x="-78" y="-270" width="44" height="56" fill={glow} opacity="0.45" stroke={rim} stroke-width="2" />
                <rect x="34" y="-270" width="44" height="56" fill={sil} stroke={rim} stroke-width="2" opacity="0.6" />
                <rect x="-78" y="-170" width="44" height="56" fill={sil} stroke={rim} stroke-width="2" opacity="0.6" />
                <rect x="34" y="-170" width="44" height="56" fill={glow} opacity="0.55" stroke={rim} stroke-width="2" />
                <rect x="-78" y="-70" width="44" height="56" fill={glow} opacity="0.35" stroke={rim} stroke-width="2" />
                <rect x="34" y="-70" width="44" height="56" fill={sil} stroke={rim} stroke-width="2" opacity="0.6" />
                <rect x="-32" y="70" width="64" height="110" fill={sil} stroke={rim} stroke-width="2.5" />
            </g>
        ),
        "window" => svgr!(
            <g transform={xform}>
                <rect x="-96" y="-160" width="192" height="230" rx="4" fill={glow} opacity="0.28" stroke={rim} stroke-width="4" />
                <line x1="0" y1="-160" x2="0" y2="70" stroke={rim} stroke-width="3.5" />
                <line x1="-96" y1="-45" x2="96" y2="-45" stroke={rim} stroke-width="3.5" />
                <rect x="-110" y="70" width="220" height="18" rx="3" fill={sil} stroke={rim} stroke-width="3" />
            </g>
        ),
        "bed" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="166" rx="150" ry="20" fill="#000000" opacity="0.55" />
                <rect x="-140" y="10" width="24" height="150" rx="4" fill={sil} stroke={rim} stroke-width="3" />
                <rect x="116" y="56" width="22" height="104" rx="4" fill={sil} stroke={rim} stroke-width="3" />
                <rect x="-126" y="76" width="252" height="62" rx="8" fill={sil} stroke={rim} stroke-width="3.5" />
                <rect x="-112" y="52" width="66" height="26" rx="10" fill={sil} stroke={rim} stroke-width="2.5" />
                <path d="M -38 76 Q 40 64 122 80 L 122 126 L -38 126 Z" fill={glow} opacity="0.22" stroke={rim} stroke-width="2" />
            </g>
        ),
        "car" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="148" rx="175" ry="22" fill="#000000" opacity="0.65" />
                <path d="M -165 110 L -150 56 L -85 46 L -45 -8 L 62 -8 L 106 46 L 164 58 L 172 110 Z" fill={sil} stroke={rim} stroke-width="3.5" />
                <polygon points="-38,2 56,2 90,44 -72,44" fill={glow} opacity="0.24" stroke={rim} stroke-width="2" />
                <circle cx="-102" cy="116" r="32" fill={sil} stroke={rim} stroke-width="4" />
                <circle cx="104" cy="116" r="32" fill={sil} stroke={rim} stroke-width="4" />
                <circle cx="158" cy="74" r="10" fill={rim} opacity={format!("{:.2}", light.flicker_mul)} />
                <rect x="-162" y="68" width="14" height="16" rx="3" fill="#EF4444" opacity="0.85" />
            </g>
        ),
        "moon" => svgr!(
            <g transform={xform}>
                <circle cx="0" cy="-160" r="140" fill={glow} opacity="0.18" />
                <circle cx="0" cy="-160" r="88" fill={rim} opacity="0.22" />
                <circle cx="0" cy="-160" r="68" fill={rim} opacity="0.88" />
                <circle cx="-18" cy="-174" r="14" fill={sil} opacity="0.18" />
                <circle cx="22" cy="-142" r="10" fill={sil} opacity="0.15" />
            </g>
        ),
        "grave" => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="176" rx="108" ry="24" fill={sil} stroke={rim} stroke-width="2.5" />
                <path d="M -62 164 L -54 -72 Q 0 -132 54 -72 L 62 164 Z" fill={sil} stroke={rim} stroke-width="3.5" />
                <line x1="0" y1="-64" x2="0" y2="28" stroke={rim} stroke-width="4" opacity="0.85" />
                <line x1="-26" y1="-32" x2="26" y2="-32" stroke={rim} stroke-width="4" opacity="0.85" />
            </g>
        ),
        _ => svgr!(
            <g transform={xform}>
                <ellipse cx="0" cy="140" rx="74" ry="16" fill="#000000" opacity="0.5" />
                <rect x="-68" y="-90" width="136" height="210" rx="12" fill={sil} stroke={rim} stroke-width="3.5" />
                <line x1="-40" y1="0" x2="40" y2="0" stroke={rim} stroke-width="3" opacity="0.8" />
            </g>
        ),
    }
}

fn render_perspective_corridor<'a>(pal: &AtmosPalette, light: &LightingState) -> Svgr<'a> {
    let (fl_x, fl_y, _) = proj(-520.0, 340.0, 0.0);
    let (fr_x, fr_y, _) = proj(520.0, 340.0, 0.0);
    let (bl_x, bl_y, _) = proj(-520.0, 340.0, 1400.0);
    let (br_x, br_y, _) = proj(520.0, 340.0, 1400.0);
    let (tl_x, tl_y, _) = proj(-520.0, -420.0, 0.0);
    let (tr_x, tr_y, _) = proj(520.0, -420.0, 0.0);
    let (btl_x, btl_y, _) = proj(-520.0, -420.0, 1400.0);
    let (btr_x, btr_y, _) = proj(520.0, -420.0, 1400.0);

    let floor_pts = format!(
        "{fl_x:.1},{fl_y:.1} {fr_x:.1},{fr_y:.1} {br_x:.1},{br_y:.1} {bl_x:.1},{bl_y:.1}"
    );
    let back_w = (br_x - bl_x).max(40.0);
    let back_h = (bl_y - btl_y).max(40.0);

    // Side doors at z = 340 and z = 820
    let doors: Svgr<'a> = [340.0_f64, 820.0_f64]
        .into_iter()
        .map(|z| {
            let (dl1_x, dl1_y, _) = proj(-518.0, 340.0, z);
            let (dl2_x, dl2_y, _) = proj(-518.0, 340.0, z + 170.0);
            let (dl3_x, dl3_y, _) = proj(-518.0, -140.0, z + 170.0);
            let (dl4_x, dl4_y, _) = proj(-518.0, -140.0, z);
            let l_pts = format!("{dl1_x:.1},{dl1_y:.1} {dl2_x:.1},{dl2_y:.1} {dl3_x:.1},{dl3_y:.1} {dl4_x:.1},{dl4_y:.1}");

            let (dr1_x, dr1_y, _) = proj(518.0, 340.0, z);
            let (dr2_x, dr2_y, _) = proj(518.0, 340.0, z + 170.0);
            let (dr3_x, dr3_y, _) = proj(518.0, -140.0, z + 170.0);
            let (dr4_x, dr4_y, _) = proj(518.0, -140.0, z);
            let r_pts = format!("{dr1_x:.1},{dr1_y:.1} {dr2_x:.1},{dr2_y:.1} {dr3_x:.1},{dr3_y:.1} {dr4_x:.1},{dr4_y:.1}");

            let (cx, cy, cs) = proj(0.0, -408.0, z + 80.0);
            let lw = (64.0 * cs).max(12.0);
            let lh = (12.0 * cs).max(4.0);
            let gr = (90.0 * cs).max(18.0);
            let op = format!("{:.3}", 0.25 * light.flicker_mul);

            svgr!(
                <g>
                    <polygon points={l_pts} fill={pal.silhouette} stroke={light.rim} stroke-width="2" opacity="0.65" />
                    <polygon points={r_pts} fill={pal.silhouette} stroke={light.rim} stroke-width="2" opacity="0.65" />
                    <circle cx={format!("{cx:.1}")} cy={format!("{cy:.1}")} r={format!("{gr:.1}")} fill={light.glow} opacity={op} />
                    <rect x={format!("{:.1}", cx - lw * 0.5)} y={format!("{:.1}", cy - lh * 0.5)} width={format!("{lw:.1}")} height={format!("{lh:.1}")} rx="3" fill={light.rim} opacity="0.85" />
                </g>
            )
        })
        .collect();

    svgr!(
        <g>
            <polygon points={floor_pts} fill={pal.silhouette} opacity="0.88" />
            <line x1={format!("{fl_x:.1}")} y1={format!("{fl_y:.1}")} x2={format!("{bl_x:.1}")} y2={format!("{bl_y:.1}")} stroke={light.rim} stroke-width="2.5" opacity="0.55" />
            <line x1={format!("{fr_x:.1}")} y1={format!("{fr_y:.1}")} x2={format!("{br_x:.1}")} y2={format!("{br_y:.1}")} stroke={light.rim} stroke-width="2.5" opacity="0.55" />
            <line x1={format!("{tl_x:.1}")} y1={format!("{tl_y:.1}")} x2={format!("{btl_x:.1}")} y2={format!("{btl_y:.1}")} stroke={light.rim} stroke-width="2" opacity="0.32" />
            <line x1={format!("{tr_x:.1}")} y1={format!("{tr_y:.1}")} x2={format!("{btr_x:.1}")} y2={format!("{btr_y:.1}")} stroke={light.rim} stroke-width="2" opacity="0.32" />
            <rect x={format!("{btl_x:.1}")} y={format!("{btl_y:.1}")} width={format!("{back_w:.1}")} height={format!("{back_h:.1}")} fill={light.glow} opacity="0.16" stroke={light.rim} stroke-width="2" />
            {doors}
        </g>
    )
}

fn render_room_scene<'a>(pal: &AtmosPalette, light: &LightingState) -> Svgr<'a> {
    let moon_op = format!("{:.3}", 0.20 * light.flicker_mul);
    svgr!(
        <g>
            <rect x="60" y="260" width="960" height="920" fill={pal.silhouette} opacity="0.55" stroke={light.rim} stroke-width="2" />
            <polygon points="0,1180 1080,1180 1080,1920 0,1920" fill={pal.silhouette} opacity="0.92" />
            <line x1="60" y1="1180" x2="1020" y2="1180" stroke={light.rim} stroke-width="2.5" opacity="0.45" />
            <rect x="640" y="420" width="260" height="340" rx="4" fill={light.glow} opacity="0.24" stroke={light.rim} stroke-width="3.5" />
            <line x1="770" y1="420" x2="770" y2="760" stroke={light.rim} stroke-width="3" />
            <line x1="640" y1="590" x2="900" y2="590" stroke={light.rim} stroke-width="3" />
            <polygon points="640,760 900,760 580,1520 260,1520" fill={light.rim} opacity={moon_op} />
            <rect x="130" y="960" width="380" height="210" rx="10" fill={pal.silhouette} stroke={light.rim} stroke-width="3" />
            <rect x="130" y="880" width="34" height="290" rx="4" fill={pal.silhouette} stroke={light.rim} stroke-width="3" />
            <rect x="172" y="930" width="90" height="32" rx="12" fill={pal.silhouette} stroke={light.rim} stroke-width="2" />
            <rect x="545" y="1020" width="110" height="150" rx="4" fill={pal.silhouette} stroke={light.rim} stroke-width="2.5" />
            <circle cx="600" cy="990" r="24" fill={pal.silhouette} stroke={light.rim} stroke-width="2.5" />
            <line x1="600" y1="990" x2="600" y2="976" stroke={light.rim} stroke-width="2.5" stroke-linecap="round" />
            <line x1="600" y1="990" x2="612" y2="994" stroke={light.rim} stroke-width="2.5" stroke-linecap="round" />
        </g>
    )
}

fn render_street_scene<'a>(pal: &AtmosPalette, light: &LightingState) -> Svgr<'a> {
    let facades: Svgr<'a> = [(40.0, 420.0, 220.0, 760.0, 1), (280.0, 310.0, 260.0, 870.0, 2), (560.0, 360.0, 240.0, 820.0, 3), (820.0, 450.0, 220.0, 730.0, 4)]
        .into_iter()
        .map(|(bx, by, bw, bh, seed)| {
            let mut wins: Vec<Svgr<'a>> = Vec::new();
            for row in 0..5 {
                for col in 0..3 {
                    let lit = hash01(seed * 17 + row, col * 13 + seed) > 0.58;
                    let wx = bx + 26.0 + (col as f64) * ((bw - 52.0) / 3.0);
                    let wy = by + 44.0 + (row as f64) * 96.0;
                    let fill = if lit { light.glow } else { pal.sky_top };
                    let op = if lit { "0.55" } else { "0.7" };
                    wins.push(svgr!(
                        <rect x={format!("{wx:.1}")} y={format!("{wy:.1}")} width="32" height="48" fill={fill} opacity={op} stroke={light.rim} stroke-width="1.2" />
                    ));
                }
            }
            let wins_svg: Svgr<'a> = wins.into_iter().collect();
            svgr!(
                <g>
                    <rect x={format!("{bx:.1}")} y={format!("{by:.1}")} width={format!("{bw:.1}")} height={format!("{bh:.1}")} fill={pal.silhouette} stroke={light.rim} stroke-width="2.5" opacity="0.92" />
                    {wins_svg}
                </g>
            )
        })
        .collect();

    let cone_op = format!("{:.3}", 0.22 * light.flicker_mul);
    svgr!(
        <g>
            {facades}
            <rect x="0" y="1180" width="1080" height="740" fill={pal.silhouette} opacity="0.94" />
            <line x1="0" y1="1180" x2="1080" y2="1180" stroke={light.rim} stroke-width="2" opacity="0.4" />
            <ellipse cx="320" cy="1460" rx="180" ry="26" fill={light.glow} opacity="0.22" />
            <ellipse cx="780" cy="1540" rx="140" ry="20" fill={light.rim} opacity="0.16" />
            <line x1="220" y1="540" x2="220" y2="1180" stroke={light.rim} stroke-width="5" />
            <path d="M 220 540 Q 260 510 310 545" fill="none" stroke={light.rim} stroke-width="4" />
            <polygon points="310,545 480,1180 140,1180" fill={light.glow} opacity={cone_op} />
            <circle cx="310" cy="552" r="14" fill={light.rim} />
        </g>
    )
}

fn render_forest_scene<'a>(pal: &AtmosPalette, light: &LightingState) -> Svgr<'a> {
    let trees: Svgr<'a> = (0..9)
        .map(|i| {
            let x = 60.0 + (i as f64) * 125.0 + (hash01(i, 9) - 0.5) * 40.0;
            let top_y = 320.0 + hash01(i, 3) * 260.0;
            let trunk_w = 18.0 + hash01(i, 7) * 22.0;
            let pts = format!(
                "{:.1},1280 {:.1},{:.1} {:.1},{:.1} {:.1},1280",
                x - trunk_w * 0.5,
                x - trunk_w * 0.35,
                top_y,
                x + trunk_w * 0.35,
                top_y,
                x + trunk_w * 0.5
            );
            svgr!(
                <g>
                    <polygon points={pts} fill={pal.silhouette} stroke={light.rim} stroke-width="2" opacity="0.88" />
                    <circle cx={format!("{x:.1}")} cy={format!("{top_y:.1}")} r={format!("{:.1}", 78.0 + hash01(i, 11) * 44.0)} fill={pal.silhouette} stroke={light.rim} stroke-width="2" opacity="0.82" />
                </g>
            )
        })
        .collect();

    svgr!(
        <g>
            {trees}
            <rect x="0" y="1240" width="1080" height="680" fill={pal.silhouette} opacity="0.94" />
        </g>
    )
}

fn render_space_scene<'a>(pal: &AtmosPalette, light: &LightingState, t: f64) -> Svgr<'a> {
    let stars: Svgr<'a> = (0..42)
        .map(|i| {
            let sx = 40.0 + hash01(i, 1) * 1000.0;
            let sy = 60.0 + hash01(i, 2) * 1450.0;
            let r = 1.4 + hash01(i, 5) * 2.6;
            let twinkle = 0.35 + 0.65 * (0.5 + 0.5 * (t * (1.5 + hash01(i, 8) * 3.0) + i as f64).sin());
            svgr!(
                <circle cx={format!("{sx:.1}")} cy={format!("{sy:.1}")} r={format!("{r:.2}")} fill={light.rim} opacity={format!("{twinkle:.2}")} />
            )
        })
        .collect();

    svgr!(
        <g>
            <ellipse cx="540" cy="640" rx="420" ry="240" fill={light.glow} opacity="0.18" transform="rotate(-18 540 640)" />
            {stars}
            <ellipse cx="540" cy="680" rx="280" ry="64" fill="none" stroke={light.rim} stroke-width="14" opacity="0.35" transform="rotate(-18 540 680)" />
            <circle cx="540" cy="680" r="145" fill={pal.silhouette} stroke={light.rim} stroke-width="4" />
            <circle cx="505" cy="645" r="120" fill={light.glow} opacity="0.22" />
            <path d="M 278 758 Q 540 825 802 602" fill="none" stroke={light.rim} stroke-width="10" opacity="0.75" />
        </g>
    )
}

fn render_scene_backdrop<'a>(
    scene: &str,
    pal: &AtmosPalette,
    light: &LightingState,
    t: f64,
) -> Svgr<'a> {
    match scene {
        "corridor" => render_perspective_corridor(pal, light),
        "room" => render_room_scene(pal, light),
        "street" => render_street_scene(pal, light),
        "forest" => render_forest_scene(pal, light),
        "space" => render_space_scene(pal, light, t),
        "void" => svgr!(
            <g>
                <ellipse cx="540" cy="1120" rx="340" ry="68" fill={light.glow} opacity="0.16" />
            </g>
        ),
        _ => render_perspective_corridor(pal, light),
    }
}

fn render_lighting_overlay<'a>(light: &LightingState) -> Svgr<'a> {
    let op = format!("{:.3}", light.beam_opacity);
    match light.mode {
        "moonlight" => svgr!(
            <polygon points="720,0 1080,0 640,1920 200,1920" fill={light.rim} opacity={op} />
        ),
        "streetlight" => svgr!(
            <polygon points="480,0 600,0 920,1920 160,1920" fill={light.glow} opacity={op} />
        ),
        "emergency-red" => svgr!(
            <rect x="0" y="0" width="1080" height="1920" fill={light.glow} opacity={op} />
        ),
        "candle" => svgr!(
            <circle cx="540" cy="980" r="540" fill={light.glow} opacity={op} />
        ),
        _ => Svgr::empty(),
    }
}

/// Renders one `2d-atmos` frame with 2.5D projection, fog layers, and rim-lighting.
pub fn render_atmos_frame<'a>(
    storyboard: &Storyboard,
    active: Option<&ActiveShot<'_>>,
    frame: Frame,
) -> Svgr<'a> {
    let pal = palette_for_mood(&storyboard.mood);
    let t = frame.seconds() as f64;

    let (camera_name, scene_name, progress, in_hush, lighting_opt, pose_name, local_t) =
        match active {
            Some(a) => (
                a.shot.camera.as_str(),
                a.shot.scene.as_str(),
                a.progress,
                a.in_hush,
                a.shot.lighting.as_deref(),
                a.shot.pose.as_deref().unwrap_or("idle"),
                (t - a.start).max(0.0),
            ),
            None => ("static", "corridor", 0.0, false, None, "idle", 1.0),
        };

    let light = resolve_lighting(lighting_opt, &pal, t, in_hush);
    let props_svg: Svgr<'a> = match active {
        Some(a) => a
            .shot
            .props
            .iter()
            .map(|p| render_atmos_prop(p, pose_name, &pal, &light, t))
            .collect(),
        None => Svgr::empty(),
    };

    let cam_xform = camera_transform(camera_name, progress, t);
    let backdrop = render_scene_backdrop(scene_name, &pal, &light, t);
    let light_overlay = render_lighting_overlay(&light);

    let fog_drift_a = (t * 14.0).sin() * 44.0;
    let fog_drift_b = (t * 9.5 + 1.4).cos() * 56.0;
    let glow_opacity = format!("{:.3}", light.glow_opacity);

    let cut_overlay: Svgr<'a> = if active.is_some() && local_t < 0.45 {
        let cut_op = ((0.45 - local_t) / 0.45).clamp(0.0, 1.0) * 0.92;
        svgr!(<rect x="0" y="0" width="1080" height="1920" fill="#000000" opacity={format!("{cut_op:.3}")} />)
    } else {
        Svgr::empty()
    };

    svgr!(
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" width="1080" height="1920">
            <defs>
                <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color={pal.sky_top} />
                    <stop offset="100%" stop-color={pal.sky_bottom} />
                </linearGradient>
                <radialGradient id="rimGlow" cx="50%" cy="42%" r="48%">
                    <stop offset="0%" stop-color={light.glow} stop-opacity={glow_opacity} />
                    <stop offset="100%" stop-color={pal.sky_top} stop-opacity="0" />
                </radialGradient>
                <radialGradient id="atmosVignette" cx="50%" cy="50%" r="70%">
                    <stop offset="55%" stop-color="#000000" stop-opacity="0" />
                    <stop offset="100%" stop-color="#000000" stop-opacity="0.62" />
                </radialGradient>
            </defs>
            <rect x="0" y="0" width="1080" height="1920" fill="url(#skyGrad)" />
            <rect x="0" y="0" width="1080" height="1920" fill="url(#rimGlow)" />
            <g transform={cam_xform}>
                {backdrop}
                {props_svg}
            </g>
            {light_overlay}
            <ellipse cx={format!("{:.1}", 540.0 + fog_drift_a)} cy="1280" rx="700" ry="145" fill={pal.fog} opacity="0.34" />
            <ellipse cx={format!("{:.1}", 540.0 + fog_drift_b)} cy="1440" rx="780" ry="185" fill={pal.sky_top} opacity="0.54" />
            <ellipse cx={format!("{:.1}", 540.0 - fog_drift_a * 0.7)} cy="1660" rx="820" ry="160" fill={pal.fog} opacity="0.24" />
            <rect x="0" y="0" width="1080" height="1920" fill="url(#atmosVignette)" />
            {cut_overlay}
        </svg>
    )
}
