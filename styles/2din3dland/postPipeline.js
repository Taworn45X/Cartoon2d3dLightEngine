/**
 * Pure Three.js 5-Pass Post-Processing Pipeline for `2din3dland` (WebGL2 + SwiftShader safe).
 *
 * Pass 1: Full Scene (Layer 0 + NOINK_LAYER = 1) -> `mainRT` (HalfFloat HDR + DepthTexture)
 * Pass 2: Layer-0 Only World Normal + Depth -> `worldRT` (`MeshNormalMaterial` override + DepthTexture)
 * Pass 3: `InkPass` (1/z signed 2nd-diff silhouettes + 50°-65° normal creases + distance taper + main-depth occlusion + fog-tinted #0b0a0c gamma composite) -> `inkRT`
 * Pass 4: `LensBlurPass` (32-tap Vogel golden-angle thin-lens DOF, bypassed when `cInf <= 0.1`) -> `dofRT`
 * Pass 5: `GradePass` (Khronos `NeutralToneMapping` + midtone curve lift + zone saturation + BT.709 3-way tint + radial vignette) -> screen
 *
 * Falls back gracefully to `renderer.render(scene, camera)` if depth/half-float targets are unavailable.
 */

import { NOINK_LAYER, getMoodPostGrade } from "../3d-diorama/stages.js";

export const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

export const INK_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tMainColor;
uniform sampler2D tMainDepth;
uniform sampler2D tWorldNormal;
uniform sampler2D tWorldDepth;

uniform vec2 uResolution;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFogDensity;
uniform float uFogMode;

float depthToInvZ( float d ) {
  float invNear = 1.0 / max( uNear, 0.001 );
  float invFar = 1.0 / max( uFar, uNear + 0.01 );
  return mix( invNear, invFar, clamp( d, 0.0, 1.0 ) );
}

vec3 decodeNormal( vec2 uv ) {
  vec3 raw = texture2D( tWorldNormal, uv ).xyz * 2.0 - 1.0;
  float lenSq = dot( raw, raw );
  return lenSq > 1e-6 ? raw * inversesqrt( lenSq ) : vec3( 0.0, 0.0, 1.0 );
}

float computeFogFactor( float distZ ) {
  if ( uFogMode > 1.5 ) {
    float f = uFogDensity * distZ;
    return clamp( 1.0 - exp( -f * f ), 0.0, 1.0 );
  }
  if ( uFogMode > 0.5 ) {
    return clamp( ( distZ - uFogNear ) / max( uFogFar - uFogNear, 0.001 ), 0.0, 1.0 );
  }
  return 0.0;
}

void main() {
  vec3 mainCol = texture2D( tMainColor, vUv ).rgb;

  float worldD = texture2D( tWorldDepth, vUv ).r;
  if ( worldD >= 0.9995 ) {
    gl_FragColor = vec4( mainCol, 1.0 );
    return;
  }

  float invZ_C = depthToInvZ( worldD );
  float worldZ = 1.0 / max( invZ_C, 1e-6 );

  float mainD = texture2D( tMainDepth, vUv ).r;
  float mainZ = 1.0 / max( depthToInvZ( mainD ), 1e-6 );

  // Suppress world ink wherever a NOINK_LAYER surface (e.g. 2D billboard) stands in front of layer 0
  float occlusion = smoothstep( worldZ * 0.955, worldZ * 0.992, mainZ );
  if ( occlusion <= 0.001 ) {
    gl_FragColor = vec4( mainCol, 1.0 );
    return;
  }

  vec3 nC = decodeNormal( vUv );
  float resScale = uResolution.y / 1920.0;
  float distT = smoothstep( 4.0, 48.0, worldZ );
  float widthPx = mix( 3.0, 1.8, distT ) * resScale;

  // Ring 1: 1px axial + diagonal signed 1/z 2nd-difference silhouettes & 50-65 deg normal creases
  vec2 oX = vec2( uTexel.x, 0.0 );
  vec2 oY = vec2( 0.0, uTexel.y );
  vec2 oD1 = vec2( uTexel.x, uTexel.y );
  vec2 oD2 = vec2( uTexel.x, -uTexel.y );

  float dXp = texture2D( tWorldDepth, vUv + oX ).r;
  float dXn = texture2D( tWorldDepth, vUv - oX ).r;
  float dYp = texture2D( tWorldDepth, vUv + oY ).r;
  float dYn = texture2D( tWorldDepth, vUv - oY ).r;
  float dD1p = texture2D( tWorldDepth, vUv + oD1 ).r;
  float dD1n = texture2D( tWorldDepth, vUv - oD1 ).r;
  float dD2p = texture2D( tWorldDepth, vUv + oD2 ).r;
  float dD2n = texture2D( tWorldDepth, vUv - oD2 ).r;

  float diff1 = 0.0;
  diff1 = max( diff1, invZ_C - 0.5 * ( depthToInvZ( dXp ) + depthToInvZ( dXn ) ) );
  diff1 = max( diff1, invZ_C - 0.5 * ( depthToInvZ( dYp ) + depthToInvZ( dYn ) ) );
  diff1 = max( diff1, ( invZ_C - 0.5 * ( depthToInvZ( dD1p ) + depthToInvZ( dD1n ) ) ) * 0.85 );
  diff1 = max( diff1, ( invZ_C - 0.5 * ( depthToInvZ( dD2p ) + depthToInvZ( dD2n ) ) ) * 0.85 );

  float depthEdge1 = smoothstep( 0.032, 0.10, diff1 / max( invZ_C, 1e-5 ) );

  float minDot1 = 1.0;
  if ( dXp < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv + oX ) ) );
  if ( dXn < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv - oX ) ) );
  if ( dYp < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv + oY ) ) );
  if ( dYn < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv - oY ) ) );
  if ( dD1p < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv + oD1 ) ) );
  if ( dD1n < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv - oD1 ) ) );
  if ( dD2p < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv + oD2 ) ) );
  if ( dD2n < 0.9995 ) minDot1 = min( minDot1, dot( nC, decodeNormal( vUv - oD2 ) ) );

  // cos(65 deg) = 0.4226, cos(50 deg) = 0.6428
  float normalEdge1 = 1.0 - smoothstep( 0.4226, 0.6428, clamp( minDot1, -1.0, 1.0 ) );
  float edge = max( depthEdge1, normalEdge1 * 0.9 );

  // Ring 2: 2px axial expansion for distance-tapered 3.0 -> 1.8 px stroke width at 1080p
  float outerWeight = smoothstep( 1.65, 2.85, widthPx );
  if ( outerWeight > 0.01 ) {
    vec2 o2X = oX * 2.0;
    vec2 o2Y = oY * 2.0;
    float d2Xp = texture2D( tWorldDepth, vUv + o2X ).r;
    float d2Xn = texture2D( tWorldDepth, vUv - o2X ).r;
    float d2Yp = texture2D( tWorldDepth, vUv + o2Y ).r;
    float d2Yn = texture2D( tWorldDepth, vUv - o2Y ).r;

    float diff2 = 0.0;
    diff2 = max( diff2, invZ_C - 0.5 * ( depthToInvZ( d2Xp ) + depthToInvZ( d2Xn ) ) );
    diff2 = max( diff2, invZ_C - 0.5 * ( depthToInvZ( d2Yp ) + depthToInvZ( d2Yn ) ) );
    float depthEdge2 = smoothstep( 0.036, 0.11, diff2 / max( invZ_C, 1e-5 ) );

    float minDot2 = 1.0;
    if ( d2Xp < 0.9995 ) minDot2 = min( minDot2, dot( nC, decodeNormal( vUv + o2X ) ) );
    if ( d2Xn < 0.9995 ) minDot2 = min( minDot2, dot( nC, decodeNormal( vUv - o2X ) ) );
    if ( d2Yp < 0.9995 ) minDot2 = min( minDot2, dot( nC, decodeNormal( vUv + o2Y ) ) );
    if ( d2Yn < 0.9995 ) minDot2 = min( minDot2, dot( nC, decodeNormal( vUv - o2Y ) ) );
    float normalEdge2 = 1.0 - smoothstep( 0.4226, 0.6428, clamp( minDot2, -1.0, 1.0 ) );

    edge = max( edge, max( depthEdge2, normalEdge2 * 0.85 ) * outerWeight );
  }

  float subPxScale = clamp( widthPx / 1.65, 0.55, 1.0 );
  float fogFactor = computeFogFactor( worldZ );
  float inkAlpha = clamp( edge * occlusion * subPxScale * 0.9 * ( 1.0 - fogFactor * 0.72 ), 0.0, 1.0 );

  if ( inkAlpha <= 0.001 ) {
    gl_FragColor = vec4( mainCol, 1.0 );
    return;
  }

  // Composite #0b0a0c ink in display-gamma space with distance fog tinting
  vec3 inkGamma = vec3( 11.0 / 255.0, 10.0 / 255.0, 12.0 / 255.0 );
  vec3 fogGamma = pow( max( uFogColor, vec3( 1e-6 ) ), vec3( 1.0 / 2.2 ) );
  vec3 tintedInkGamma = mix( inkGamma, fogGamma, clamp( fogFactor * 0.92, 0.0, 1.0 ) );

  vec3 sceneGamma = pow( max( mainCol, vec3( 1e-6 ) ), vec3( 1.0 / 2.2 ) );
  vec3 blendedGamma = mix( sceneGamma, tintedInkGamma, inkAlpha );
  vec3 outLinear = pow( max( blendedGamma, vec3( 1e-6 ) ), vec3( 2.2 ) );

  gl_FragColor = vec4( outLinear, 1.0 );
}
`;

export const LENS_BLUR_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uResolution;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
uniform float uFocusDist;
uniform float uCInf;

float depthToViewZ( float d ) {
  float invNear = 1.0 / max( uNear, 0.001 );
  float invFar = 1.0 / max( uFar, uNear + 0.01 );
  float invZ = mix( invNear, invFar, clamp( d, 0.0, 1.0 ) );
  return 1.0 / max( invZ, 1e-6 );
}

float computeCoc( float z ) {
  float f = max( uFocusDist, 0.5 );
  float raw = uCInf * ( z - f ) / max( z * f, 0.25 );
  return clamp( ( abs( raw ) - 0.12 ) / 0.88, 0.0, 1.0 );
}

void main() {
  vec4 centerSample = texture2D( tColor, vUv );
  if ( uCInf <= 0.1 ) {
    gl_FragColor = centerSample;
    return;
  }

  float centerZ = depthToViewZ( texture2D( tDepth, vUv ).r );
  float centerCoc = computeCoc( centerZ );
  if ( centerCoc <= 0.005 ) {
    gl_FragColor = centerSample;
    return;
  }

  float resScale = uResolution.y / 1920.0;
  float maxRadiusPx = 10.0 * resScale * clamp( uCInf / 10.0, 0.0, 1.2 );
  float blurRadiusPx = centerCoc * maxRadiusPx;
  if ( blurRadiusPx < 0.35 ) {
    gl_FragColor = centerSample;
    return;
  }

  vec2 radiusUv = blurRadiusPx * uTexel;
  vec3 accum = centerSample.rgb * 0.12;
  float totalWeight = 0.12;

  const float GOLDEN_ANGLE = 2.39996323;
  for ( int i = 0; i < 32; i++ ) {
    float fi = float( i ) + 0.5;
    float r = sqrt( fi / 32.0 );
    float theta = fi * GOLDEN_ANGLE;
    vec2 suv = clamp( vUv + vec2( cos( theta ), sin( theta ) ) * ( r * radiusUv ), vec2( 0.001 ), vec2( 0.999 ) );

    vec3 sCol = texture2D( tColor, suv ).rgb;
    float sZ = depthToViewZ( texture2D( tDepth, suv ).r );
    float sCoc = computeCoc( sZ );

    // Guard against in-focus foreground (e.g. 2D billboard silhouettes) bleeding halos onto blurred background
    float fgGuard = sZ < centerZ ? smoothstep( 0.05, 0.35, sCoc ) : 1.0;
    float w = mix( 0.25, 1.0, sCoc ) * fgGuard;

    accum += sCol * w;
    totalWeight += w;
  }

  gl_FragColor = vec4( accum / max( totalWeight, 1e-4 ), 1.0 );
}
`;

export const GRADE_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tColor;
uniform float uExposure;
uniform float uMidLift;
uniform vec3 uSatZone;
uniform vec3 uTintShadow;
uniform vec3 uTintMid;
uniform vec3 uTintHigh;
uniform float uVignetteStrength;
uniform vec3 uVignetteColor;

vec3 neutralToneMapping( vec3 color ) {
  const float startCompression = 0.8 - 0.04;
  const float desaturation = 0.15;

  float x = min( color.r, min( color.g, color.b ) );
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;

  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < startCompression ) return color;

  const float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / ( peak + d - startCompression );
  color *= newPeak / peak;

  float g = 1.0 - 1.0 / ( desaturation * ( peak - newPeak ) + 1.0 );
  return mix( color, newPeak * vec3( 1.0 ), g );
}

vec3 linearToSRGBVec( vec3 c ) {
  vec3 clamped = clamp( c, 0.0, 1.0 );
  vec3 low = clamped * 12.92;
  vec3 high = 1.055 * pow( max( clamped, vec3( 0.0031308 ) ), vec3( 1.0 / 2.4 ) ) - 0.055;
  return mix( low, high, step( vec3( 0.0031308 ), clamped ) );
}

void main() {
  vec3 lin = max( texture2D( tColor, vUv ).rgb, vec3( 0.0 ) ) * uExposure;
  vec3 mapped = clamp( neutralToneMapping( lin ), 0.0, 1.0 );

  float lumaLin = dot( mapped, vec3( 0.2126, 0.7152, 0.0722 ) );
  float wShadow = 1.0 - smoothstep( 0.04, 0.30, lumaLin );
  float wHigh = smoothstep( 0.42, 0.85, lumaLin );
  float wMid = clamp( 1.0 - wShadow - wHigh, 0.0, 1.0 );

  vec3 srgb = linearToSRGBVec( mapped );

  // Subtle midtone curve lift
  srgb = clamp( srgb + uMidLift * 4.0 * srgb * ( 1.0 - srgb ), 0.0, 1.0 );

  // BT.709 zone saturation
  float lumaSrgb = dot( srgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  float zoneSat = wShadow * uSatZone.x + wMid * uSatZone.y + wHigh * uSatZone.z;
  srgb = clamp( mix( vec3( lumaSrgb ), srgb, zoneSat ), 0.0, 1.0 );

  // BT.709 3-way tint
  vec3 tint = wShadow * uTintShadow + wMid * uTintMid + wHigh * uTintHigh;
  srgb = clamp( srgb * tint, 0.0, 1.0 );

  // Clean radial vignette matching 9:16 framing center
  vec2 delta = ( vUv - vec2( 0.5, 0.48 ) ) * vec2( 1.0, 1.12 );
  float r = length( delta );
  float vig = smoothstep( 0.44, 0.98, r ) * clamp( uVignetteStrength, 0.0, 0.85 );
  srgb = mix( srgb, uVignetteColor, vig );

  gl_FragColor = vec4( clamp( srgb, 0.0, 1.0 ), 1.0 );
}
`;

export const POST_SHADERS = Object.freeze({
  FULLSCREEN_VERT,
  INK_FRAG,
  LENS_BLUR_FRAG,
  GRADE_FRAG,
});

const DOF_CINF_BY_CAMERA = Object.freeze({
  "close-up": 10,
  "close-left": 10,
  "close-right": 10,
  "over-shoulder-left": 7,
  "over-shoulder-right": 7,
  "slow-push": 2.5,
  "pull-back": 2.5,
  jolt: 2.5,
  orbit: 2.5,
  "wide-establish": 0,
  "helicopter-flyover": 0,
  "aerial-swoop": 0,
  "city-pan-in": 0,
  static: 0,
});

const GRADE_PRESETS = Object.freeze({
  day: Object.freeze({
    midLift: 0.025,
    satZone: [0.98, 1.04, 1.0],
    tintShadow: [0.96, 0.97, 1.04],
    tintMid: [1.01, 1.0, 0.99],
    tintHigh: [1.03, 1.01, 0.97],
  }),
  playful: Object.freeze({
    midLift: 0.03,
    satZone: [1.02, 1.1, 1.04],
    tintShadow: [0.97, 0.95, 1.04],
    tintMid: [1.02, 1.01, 1.0],
    tintHigh: [1.03, 1.01, 0.98],
  }),
  sunset: Object.freeze({
    midLift: 0.024,
    satZone: [0.98, 1.08, 1.02],
    tintShadow: [0.95, 0.93, 1.05],
    tintMid: [1.04, 0.99, 0.94],
    tintHigh: [1.06, 1.0, 0.9],
  }),
  horror: Object.freeze({
    midLift: -0.015,
    satZone: [0.82, 0.88, 0.9],
    tintShadow: [0.88, 0.9, 1.06],
    tintMid: [0.93, 0.96, 1.03],
    tintHigh: [0.96, 0.99, 1.06],
  }),
  moonlight: Object.freeze({
    midLift: -0.01,
    satZone: [0.86, 0.92, 0.94],
    tintShadow: [0.86, 0.94, 1.1],
    tintMid: [0.92, 0.97, 1.06],
    tintHigh: [0.95, 1.0, 1.08],
  }),
  neon: Object.freeze({
    midLift: 0.01,
    satZone: [0.95, 1.04, 1.06],
    tintShadow: [0.9, 0.88, 1.08],
    tintMid: [0.97, 0.96, 1.05],
    tintHigh: [1.02, 0.98, 1.06],
  }),
  urgent: Object.freeze({
    midLift: 0.015,
    satZone: [0.94, 1.06, 1.02],
    tintShadow: [0.94, 0.88, 0.96],
    tintMid: [1.04, 0.95, 0.93],
    tintHigh: [1.06, 0.96, 0.9],
  }),
  tense: Object.freeze({
    midLift: 0.005,
    satZone: [0.9, 0.96, 0.98],
    tintShadow: [0.9, 0.9, 1.05],
    tintMid: [0.97, 0.96, 1.02],
    tintHigh: [1.02, 1.0, 1.02],
  }),
  clinical: Object.freeze({
    midLift: 0.018,
    satZone: [0.92, 0.96, 0.95],
    tintShadow: [0.95, 0.98, 1.03],
    tintMid: [0.99, 1.0, 1.02],
    tintHigh: [0.99, 1.01, 1.03],
  }),
});

export function resolveCameraDofConfig(cameraType = "wide-establish") {
  const key = String(cameraType || "wide-establish");
  const cInf = Object.prototype.hasOwnProperty.call(DOF_CINF_BY_CAMERA, key)
    ? DOF_CINF_BY_CAMERA[key]
    : 0;
  return { cInf };
}

function resolveGradePresetKey(mood = "calm", lighting = null) {
  if (lighting === "moonlight" || lighting === "cold_corridor") return "moonlight";
  if (lighting === "neon-rim" || lighting === "noir_rim") return "neon";
  if (lighting === "flicker" || lighting === "dim-backlit") return "horror";
  if (lighting === "sunset" || lighting === "candle" || lighting === "warm_desk") return "sunset";
  if (lighting === "overcast") return "clinical";

  switch (mood) {
    case "horror":
    case "dread":
    case "hollow":
      return "horror";
    case "warm":
      return "sunset";
    case "urgent":
      return "urgent";
    case "tense":
      return "tense";
    case "clinical":
      return "clinical";
    case "playful":
      return "playful";
    default:
      return "day";
  }
}

function parseCssHexToSrgbTuple(hexStr = "#0b0f1c") {
  const s = String(hexStr || "").trim().replace(/^#/, "");
  if (s.length === 6) {
    const r = parseInt(s.slice(0, 2), 16) / 255;
    const g = parseInt(s.slice(2, 4), 16) / 255;
    const b = parseInt(s.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
  }
  return [0.04, 0.06, 0.11];
}

export function resolveGradeConfig(opts = {}) {
  const mood = opts.mood || "calm";
  const lighting = opts.lighting ?? null;
  const effects = Array.isArray(opts.effects) ? opts.effects : [];
  const baseGrade = getMoodPostGrade(mood, lighting, effects);
  const presetKey = resolveGradePresetKey(mood, lighting);
  const preset = GRADE_PRESETS[presetKey] || GRADE_PRESETS.day;

  const exposure = Number.isFinite(Number(opts.exposure))
    ? Number(opts.exposure)
    : baseGrade.exposure;

  let vignetteStrength = Number.isFinite(Number(opts.vignetteStrength))
    ? Number(opts.vignetteStrength)
    : baseGrade.vignetteStrength;
  if (effects.includes("vignette-pulse") && Number.isFinite(Number(opts.t))) {
    vignetteStrength *= 0.88 + 0.18 * (0.5 + 0.5 * Math.sin(Number(opts.t) * 5.0));
  }

  const vignetteColor = parseCssHexToSrgbTuple(opts.vignetteColor || baseGrade.vignetteColor);

  return {
    presetKey,
    exposure,
    midLift: preset.midLift,
    satZone: preset.satZone,
    tintShadow: preset.tintShadow,
    tintMid: preset.tintMid,
    tintHigh: preset.tintHigh,
    vignetteStrength,
    vignetteColor,
  };
}

function applyColorValue(THREE, target, val) {
  if (!target || val == null) return;
  if (val.isColor) {
    target.copy(val);
    return;
  }
  if (Array.isArray(val) && val.length >= 3) {
    target.setRGB(Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0);
    return;
  }
  if (typeof target.set === "function") {
    target.set(val);
  }
}

function makeFallbackPipeline(renderer) {
  return {
    active: false,
    render(scene, camera) {
      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    },
    resize() {},
    dispose() {},
  };
}

/**
 * Create the 5-pass `PostPipeline` (`InkPass`, `LensBlurPass`, `GradePass`).
 * Automatically checks WebGL2/depth/half-float FBO completeness and falls back cleanly.
 */
export function createPostPipeline({ THREE, renderer, width = 1080, height = 1920 } = {}) {
  if (
    !THREE ||
    !renderer ||
    typeof renderer.setRenderTarget !== "function" ||
    !THREE.WebGLRenderTarget ||
    !THREE.DepthTexture ||
    !THREE.ShaderMaterial ||
    !THREE.MeshNormalMaterial ||
    !THREE.OrthographicCamera ||
    !THREE.PlaneGeometry
  ) {
    return makeFallbackPipeline(renderer);
  }

  const gl = typeof renderer.getContext === "function" ? renderer.getContext() : null;
  if (!gl) {
    return makeFallbackPipeline(renderer);
  }

  const isWebGL2 =
    Boolean(renderer.capabilities?.isWebGL2) ||
    (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext);

  if (!isWebGL2) {
    const hasDepthTex = Boolean(gl.getExtension?.("WEBGL_depth_texture"));
    if (!hasDepthTex) return makeFallbackPipeline(renderer);
  }

  // Request float/half-float color attachment extensions before allocating HalfFloat targets
  renderer.extensions?.get?.("EXT_color_buffer_float");
  renderer.extensions?.get?.("EXT_color_buffer_half_float");
  const hasHalfFloatRender = Boolean(
    gl.getExtension?.("EXT_color_buffer_float") ||
    gl.getExtension?.("EXT_color_buffer_half_float") ||
    renderer.extensions?.has?.("EXT_color_buffer_float") ||
    renderer.extensions?.has?.("EXT_color_buffer_half_float")
  );
  if (!hasHalfFloatRender) {
    return makeFallbackPipeline(renderer);
  }

  let curWidth = Math.max(1, Math.round(Number(width) || 1080));
  let curHeight = Math.max(1, Math.round(Number(height) || 1920));

  const createdTargets = [];
  const makeDepthTex = (w, h) => {
    const dt = new THREE.DepthTexture(w, h);
    dt.format = THREE.DepthFormat;
    dt.type = THREE.UnsignedIntType;
    dt.minFilter = THREE.NearestFilter;
    dt.magFilter = THREE.NearestFilter;
    dt.generateMipmaps = false;
    return dt;
  };

  let mainRT = null;
  let worldRT = null;
  let inkRT = null;
  let dofRT = null;

  const verifyFbo = (rt) => {
    const prev = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(rt);
      if (typeof gl.checkFramebufferStatus === "function") {
        return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      }
      return true;
    } catch {
      return false;
    } finally {
      renderer.setRenderTarget(prev);
    }
  };

  try {
    mainRT = new THREE.WebGLRenderTarget(curWidth, curHeight, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: makeDepthTex(curWidth, curHeight),
    });
    createdTargets.push(mainRT);

    worldRT = new THREE.WebGLRenderTarget(curWidth, curHeight, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: makeDepthTex(curWidth, curHeight),
    });
    createdTargets.push(worldRT);

    inkRT = new THREE.WebGLRenderTarget(curWidth, curHeight, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });
    createdTargets.push(inkRT);

    dofRT = new THREE.WebGLRenderTarget(curWidth, curHeight, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });
    createdTargets.push(dofRT);

    for (const rt of createdTargets) {
      if (!verifyFbo(rt)) {
        for (const t of createdTargets) {
          t.depthTexture?.dispose?.();
          t.dispose?.();
        }
        return makeFallbackPipeline(renderer);
      }
    }
  } catch {
    for (const t of createdTargets) {
      t.depthTexture?.dispose?.();
      t.dispose?.();
    }
    return makeFallbackPipeline(renderer);
  }

  const normalOverrideMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  const normalClearColor = new THREE.Color(0x8080ff);
  const savedClearColor = new THREE.Color();

  const inkUniforms = {
    tMainColor: { value: mainRT.texture },
    tMainDepth: { value: mainRT.depthTexture },
    tWorldNormal: { value: worldRT.texture },
    tWorldDepth: { value: worldRT.depthTexture },
    uResolution: { value: new THREE.Vector2(curWidth, curHeight) },
    uTexel: { value: new THREE.Vector2(1 / curWidth, 1 / curHeight) },
    uNear: { value: 0.1 },
    uFar: { value: 280.0 },
    uFogColor: { value: new THREE.Color(0x89b4d8) },
    uFogNear: { value: 24.0 },
    uFogFar: { value: 185.0 },
    uFogDensity: { value: 0.0 },
    uFogMode: { value: 0.0 },
  };
  const inkMat = new THREE.ShaderMaterial({
    uniforms: inkUniforms,
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: INK_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const dofUniforms = {
    tColor: { value: inkRT.texture },
    tDepth: { value: mainRT.depthTexture },
    uResolution: { value: new THREE.Vector2(curWidth, curHeight) },
    uTexel: { value: new THREE.Vector2(1 / curWidth, 1 / curHeight) },
    uNear: { value: 0.1 },
    uFar: { value: 280.0 },
    uFocusDist: { value: 5.0 },
    uCInf: { value: 0.0 },
  };
  const dofMat = new THREE.ShaderMaterial({
    uniforms: dofUniforms,
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: LENS_BLUR_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const gradeUniforms = {
    tColor: { value: inkRT.texture },
    uExposure: { value: 1.0 },
    uMidLift: { value: 0.025 },
    uSatZone: { value: new THREE.Vector3(0.98, 1.04, 1.0) },
    uTintShadow: { value: new THREE.Vector3(0.96, 0.97, 1.04) },
    uTintMid: { value: new THREE.Vector3(1.01, 1.0, 0.99) },
    uTintHigh: { value: new THREE.Vector3(1.03, 1.01, 0.97) },
    uVignetteStrength: { value: 0.24 },
    uVignetteColor: { value: new THREE.Vector3(0.04, 0.06, 0.11) },
  };
  const gradeMat = new THREE.ShaderMaterial({
    uniforms: gradeUniforms,
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: GRADE_FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const fsScene = new THREE.Scene();
  const fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const fsGeo = new THREE.PlaneGeometry(2, 2);
  const fsMesh = new THREE.Mesh(fsGeo, inkMat);
  fsMesh.frustumCulled = false;
  fsScene.add(fsMesh);

  let disposed = false;
  let active = true;

  function resize(w, h) {
    if (disposed || !active) return;
    const nextW = Math.max(1, Math.round(Number(w) || 1));
    const nextH = Math.max(1, Math.round(Number(h) || 1));
    if (nextW === curWidth && nextH === curHeight) return;

    curWidth = nextW;
    curHeight = nextH;

    mainRT.setSize(curWidth, curHeight);
    worldRT.setSize(curWidth, curHeight);
    inkRT.setSize(curWidth, curHeight);
    dofRT.setSize(curWidth, curHeight);

    inkUniforms.uResolution.value.set(curWidth, curHeight);
    inkUniforms.uTexel.value.set(1 / curWidth, 1 / curHeight);
    dofUniforms.uResolution.value.set(curWidth, curHeight);
    dofUniforms.uTexel.value.set(1 / curWidth, 1 / curHeight);
  }

  function render(scene, camera, opts = {}) {
    if (!scene || !camera) return;
    if (disposed || !active) {
      renderer.render(scene, camera);
      return;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevCameraMask = camera.layers.mask;
    const prevOverride = scene.overrideMaterial;
    const prevBackground = scene.background;
    const prevShadowAutoUpdate = renderer.shadowMap ? renderer.shadowMap.autoUpdate : true;
    if (typeof renderer.getClearColor === "function") {
      renderer.getClearColor(savedClearColor);
    }
    const prevClearAlpha = typeof renderer.getClearAlpha === "function" ? renderer.getClearAlpha() : 1;

    try {
      // Pass 1: Full scene HDR (layer 0 + NOINK_LAYER = 1) -> mainRT
      camera.layers.enable(0);
      camera.layers.enable(NOINK_LAYER);
      renderer.autoClear = true;
      renderer.setRenderTarget(mainRT);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      // Pass 2: Layer-0 only World Normal + Depth -> worldRT
      camera.layers.set(0);
      scene.overrideMaterial = normalOverrideMat;
      scene.background = null;
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(worldRT);
      renderer.setClearColor(normalClearColor, 1.0);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      // Restore scene/camera/shadow state before screen-space passes
      scene.overrideMaterial = prevOverride;
      scene.background = prevBackground;
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
      camera.layers.mask = prevCameraMask;
      renderer.setClearColor(savedClearColor, prevClearAlpha);

      // Pass 3: Screen-space InkPass -> inkRT
      const nearZ = Number(camera.near) || 0.1;
      const farZ = Number(camera.far) || 280.0;
      inkUniforms.uNear.value = nearZ;
      inkUniforms.uFar.value = farZ;

      const fogSourceColor = opts.fogColor ?? scene.fog?.color;
      if (fogSourceColor != null) {
        applyColorValue(THREE, inkUniforms.uFogColor.value, fogSourceColor);
      }

      if (opts.fogNear != null && opts.fogFar != null) {
        inkUniforms.uFogMode.value = 1.0;
        inkUniforms.uFogNear.value = Number(opts.fogNear);
        inkUniforms.uFogFar.value = Number(opts.fogFar);
      } else if (scene.fog?.isFog) {
        inkUniforms.uFogMode.value = 1.0;
        inkUniforms.uFogNear.value = Number(scene.fog.near ?? 24);
        inkUniforms.uFogFar.value = Number(scene.fog.far ?? 185);
      } else if (opts.fogDensity != null || scene.fog?.isFogExp2) {
        inkUniforms.uFogMode.value = 2.0;
        inkUniforms.uFogDensity.value = Number(opts.fogDensity ?? scene.fog?.density ?? 0.012);
      } else {
        inkUniforms.uFogMode.value = 0.0;
      }

      fsMesh.material = inkMat;
      renderer.setRenderTarget(inkRT);
      renderer.clear(true, false, false);
      renderer.render(fsScene, fsCamera);

      // Pass 4: Thin-lens Vogel DOF (bypass cleanly when cInf <= 0.1)
      const cInf =
        typeof opts.cInf === "number" && Number.isFinite(opts.cInf)
          ? opts.cInf
          : resolveCameraDofConfig(opts.cameraType).cInf;

      let gradeInputTex = inkRT.texture;
      if (cInf > 0.1) {
        const focusDist = Number.isFinite(Number(opts.focusDist))
          ? Math.max(0.5, Number(opts.focusDist))
          : 5.0;
        dofUniforms.tColor.value = inkRT.texture;
        dofUniforms.tDepth.value = mainRT.depthTexture;
        dofUniforms.uNear.value = nearZ;
        dofUniforms.uFar.value = farZ;
        dofUniforms.uFocusDist.value = focusDist;
        dofUniforms.uCInf.value = cInf;

        fsMesh.material = dofMat;
        renderer.setRenderTarget(dofRT);
        renderer.clear(true, false, false);
        renderer.render(fsScene, fsCamera);
        gradeInputTex = dofRT.texture;
      }

      // Pass 5: NeutralToneMapping + GLSL GradePass -> screen (prevTarget)
      const gradeCfg = resolveGradeConfig({
        mood: opts.mood,
        lighting: opts.lighting,
        effects: opts.effects,
        exposure: opts.exposure ?? renderer.toneMappingExposure ?? 1.0,
        vignetteStrength: opts.vignetteStrength,
        vignetteColor: opts.vignetteColor,
        t: opts.t,
      });

      gradeUniforms.tColor.value = gradeInputTex;
      gradeUniforms.uExposure.value = gradeCfg.exposure;
      gradeUniforms.uMidLift.value = gradeCfg.midLift;
      gradeUniforms.uSatZone.value.set(...gradeCfg.satZone);
      gradeUniforms.uTintShadow.value.set(...gradeCfg.tintShadow);
      gradeUniforms.uTintMid.value.set(...gradeCfg.tintMid);
      gradeUniforms.uTintHigh.value.set(...gradeCfg.tintHigh);
      gradeUniforms.uVignetteStrength.value = gradeCfg.vignetteStrength;
      gradeUniforms.uVignetteColor.value.set(...gradeCfg.vignetteColor);

      fsMesh.material = gradeMat;
      renderer.setRenderTarget(prevTarget);
      renderer.clear(true, false, false);
      renderer.render(fsScene, fsCamera);
    } catch {
      // Restore state and gracefully fall back to direct scene render
      scene.overrideMaterial = prevOverride;
      scene.background = prevBackground;
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
      camera.layers.mask = prevCameraMask;
      camera.layers.enable(0);
      camera.layers.enable(NOINK_LAYER);
      renderer.setClearColor(savedClearColor, prevClearAlpha);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
      active = false;
      renderer.render(scene, camera);
      return;
    }

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    for (const rt of [mainRT, worldRT, inkRT, dofRT]) {
      rt?.depthTexture?.dispose?.();
      rt?.dispose?.();
    }
    fsGeo?.dispose?.();
    normalOverrideMat?.dispose?.();
    inkMat?.dispose?.();
    dofMat?.dispose?.();
    gradeMat?.dispose?.();
  }

  return {
    get active() {
      return active && !disposed;
    },
    render,
    resize,
    dispose,
  };
}
