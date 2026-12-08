/**
 * Cel-Shaded Billboard `cardShade` & Two-Tone 3D World Material Shaders for `2din3dland`.
 *
 * - `applyCardShadeShader`: replaces flat-quad Lambert/Standard `N·L`, `indirectDiffuse`, and IBL
 *   on 2D character billboard cards with shadow-map `sunVis` capture, mood-aware shadow floor,
 *   luma-normalized tint, and UV-space rim/side gradient.
 * - `applyTwoToneWorldShader`: patches `MeshStandardMaterial` / `MeshLambertMaterial` /
 *   `MeshPhongMaterial` via `onBeforeCompile` so diffuse world geometry renders with stylized
 *   two-tone sunlight/sky shading while keeping specular on metals (`metalness >= 0.45`) and Phong.
 *
 * Kept Three.js-import-free (accepts `opts.THREE`) so both browser and Node mock runners work cleanly.
 */

const FALLBACK_LIGHTS_FRAGMENT_BEGIN = /* glsl */ `
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif
`;

export const MOOD_TOON_PALETTES = Object.freeze({
  calm: Object.freeze({
    lit: [1.38, 1.32, 1.22],
    shade: [0.76, 0.72, 0.86],
    lift: [0.02, 0.02, 0.04],
    lambert: 0.35,
    sideK: 0.86,
    term: 0.2,
    bounce: [0.01, 0.01, 0.01],
    sat: 1.05,
    charTint: [1.0, 0.94, 0.92],
    charShade: 0.86,
    charGrad: 0.07,
    bodyGrad: 0.2,
    sideTint: [0.92, 0.9, 0.96],
  }),
  playful: Object.freeze({
    lit: [1.42, 1.35, 1.24],
    shade: [0.78, 0.73, 0.88],
    lift: [0.025, 0.025, 0.045],
    lambert: 0.35,
    sideK: 0.87,
    term: 0.2,
    bounce: [0.02, 0.01, 0.02],
    sat: 1.1,
    charTint: [1.0, 0.95, 0.94],
    charShade: 0.87,
    charGrad: 0.07,
    bodyGrad: 0.2,
    sideTint: [0.92, 0.9, 0.97],
  }),
  warm: Object.freeze({
    lit: [1.42, 0.86, 0.54],
    shade: [0.28, 0.3, 0.68],
    lift: [0.035, 0.03, 0.07],
    lambert: 0.35,
    sideK: 0.82,
    term: 0.14,
    bounce: [0.04, 0.02, 0],
    sat: 1.1,
    charTint: [1.0, 0.82, 0.64],
    charShade: 0.86,
    charGrad: 0.09,
    bodyGrad: 0.23,
    sideTint: [0.87, 0.82, 0.95],
  }),
  clinical: Object.freeze({
    lit: [1.36, 1.38, 1.42],
    shade: [0.78, 0.82, 0.9],
    lift: [0.025, 0.03, 0.045],
    lambert: 0.3,
    sideK: 0.88,
    term: 0.24,
    bounce: [0, 0, 0],
    sat: 0.96,
    charTint: [0.96, 0.98, 1.0],
    charShade: 0.88,
    charGrad: 0.06,
    bodyGrad: 0.18,
    sideTint: [0.91, 0.93, 0.98],
  }),
  tense: Object.freeze({
    lit: [1.18, 1.16, 1.24],
    shade: [0.26, 0.26, 0.4],
    lift: [0.03, 0.03, 0.07],
    lambert: 0.38,
    sideK: 0.78,
    term: 0.15,
    bounce: [0, 0, 0],
    sat: 0.95,
    charTint: [0.94, 0.92, 0.98],
    charShade: 0.78,
    charGrad: 0.09,
    bodyGrad: 0.23,
    sideTint: [0.86, 0.84, 0.95],
  }),
  urgent: Object.freeze({
    lit: [1.36, 0.98, 0.76],
    shade: [0.26, 0.2, 0.34],
    lift: [0.035, 0.025, 0.06],
    lambert: 0.38,
    sideK: 0.8,
    term: 0.14,
    bounce: [0.03, 0.01, 0],
    sat: 1.08,
    charTint: [1.0, 0.86, 0.76],
    charShade: 0.76,
    charGrad: 0.1,
    bodyGrad: 0.24,
    sideTint: [0.88, 0.82, 0.94],
  }),
  hollow: Object.freeze({
    lit: [1.06, 1.14, 1.3],
    shade: [0.22, 0.26, 0.4],
    lift: [0.025, 0.035, 0.07],
    lambert: 0.4,
    sideK: 0.76,
    term: 0.18,
    bounce: [0, 0, 0],
    sat: 0.88,
    charTint: [0.84, 0.9, 1.0],
    charShade: 0.72,
    charGrad: 0.09,
    bodyGrad: 0.23,
    sideTint: [0.84, 0.87, 0.96],
  }),
  dread: Object.freeze({
    lit: [0.95, 1.05, 1.28],
    shade: [0.16, 0.19, 0.32],
    lift: [0.02, 0.025, 0.055],
    lambert: 0.42,
    sideK: 0.72,
    term: 0.14,
    bounce: [0, 0, 0],
    sat: 0.86,
    charTint: [0.78, 0.86, 1.0],
    charShade: 0.62,
    charGrad: 0.11,
    bodyGrad: 0.26,
    sideTint: [0.8, 0.83, 0.96],
  }),
  horror: Object.freeze({
    lit: [0.9, 0.96, 1.14],
    shade: [0.13, 0.14, 0.24],
    lift: [0.018, 0.016, 0.045],
    lambert: 0.44,
    sideK: 0.68,
    term: 0.12,
    bounce: [0, 0, 0],
    sat: 0.84,
    charTint: [0.8, 0.82, 0.96],
    charShade: 0.56,
    charGrad: 0.12,
    bodyGrad: 0.28,
    sideTint: [0.78, 0.78, 0.94],
  }),
});

export const LIGHTING_TOON_OVERRIDES = Object.freeze({
  "studio-key": Object.freeze({
    lit: [1.38, 1.32, 1.22],
    shade: [0.76, 0.72, 0.86],
    lift: [0.02, 0.02, 0.04],
    sideK: 0.86,
    term: 0.2,
    bounce: [0.01, 0.01, 0.01],
    sat: 1.05,
    charTint: [1.0, 0.94, 0.92],
    charShade: 0.86,
    charGrad: 0.07,
    bodyGrad: 0.2,
    sideTint: [0.92, 0.9, 0.96],
    castShadow: false,
  }),
  studio_soft: Object.freeze({
    lit: [1.36, 1.32, 1.24],
    shade: [0.78, 0.75, 0.88],
    lift: [0.025, 0.025, 0.045],
    sideK: 0.88,
    term: 0.22,
    bounce: [0.01, 0.01, 0.01],
    sat: 1.04,
    charTint: [1.0, 0.95, 0.93],
    charShade: 0.87,
    charGrad: 0.06,
    bodyGrad: 0.18,
    sideTint: [0.92, 0.9, 0.96],
    castShadow: false,
  }),
  overcast: Object.freeze({
    lit: [1.22, 1.24, 1.28],
    shade: [0.8, 0.82, 0.9],
    lift: [0.025, 0.028, 0.04],
    sideK: 0.9,
    term: 0.28,
    bounce: [0, 0, 0],
    sat: 0.96,
    charTint: [0.96, 0.97, 1.0],
    charShade: 0.88,
    charGrad: 0.05,
    bodyGrad: 0.16,
    sideTint: [0.92, 0.92, 0.96],
    castShadow: false,
  }),
  sunset: Object.freeze({
    lit: [1.42, 0.86, 0.54],
    shade: [0.26, 0.28, 0.76],
    lift: [0.04, 0.03, 0.09],
    sideK: 0.82,
    term: 0.14,
    bounce: [0.04, 0.02, 0],
    sat: 1.1,
    charTint: [1.0, 0.78, 0.56],
    charShade: 0.88,
    charGrad: 0.1,
    bodyGrad: 0.25,
    sideTint: [0.85, 0.8, 0.95],
    castShadow: true,
  }),
  candle: Object.freeze({
    lit: [1.38, 0.92, 0.56],
    shade: [0.24, 0.2, 0.36],
    lift: [0.03, 0.02, 0.05],
    sideK: 0.78,
    term: 0.16,
    bounce: [0.04, 0.02, 0],
    sat: 1.08,
    charTint: [1.0, 0.8, 0.58],
    charShade: 0.78,
    charGrad: 0.11,
    bodyGrad: 0.26,
    sideTint: [0.84, 0.78, 0.94],
    castShadow: true,
  }),
  warm_desk: Object.freeze({
    lit: [1.38, 0.94, 0.6],
    shade: [0.26, 0.22, 0.38],
    lift: [0.03, 0.022, 0.05],
    sideK: 0.8,
    term: 0.18,
    bounce: [0.03, 0.02, 0],
    sat: 1.06,
    charTint: [1.0, 0.82, 0.62],
    charShade: 0.8,
    charGrad: 0.1,
    bodyGrad: 0.24,
    sideTint: [0.85, 0.8, 0.94],
    castShadow: true,
  }),
  moonlight: Object.freeze({
    lit: [0.86, 1.04, 1.38],
    shade: [0.2, 0.26, 0.46],
    lift: [0.02, 0.03, 0.06],
    sideK: 0.76,
    term: 0.16,
    bounce: [0, 0, 0.02],
    sat: 0.92,
    charTint: [0.76, 0.86, 1.0],
    charShade: 0.66,
    charGrad: 0.11,
    bodyGrad: 0.26,
    sideTint: [0.76, 0.82, 0.98],
    castShadow: true,
  }),
  cold_corridor: Object.freeze({
    lit: [0.9, 1.06, 1.34],
    shade: [0.22, 0.28, 0.46],
    lift: [0.02, 0.03, 0.06],
    sideK: 0.78,
    term: 0.18,
    bounce: [0, 0, 0.01],
    sat: 0.9,
    charTint: [0.8, 0.88, 1.0],
    charShade: 0.68,
    charGrad: 0.1,
    bodyGrad: 0.25,
    sideTint: [0.78, 0.84, 0.98],
    castShadow: true,
  }),
  "neon-rim": Object.freeze({
    lit: [0.92, 0.96, 1.32],
    shade: [0.16, 0.16, 0.32],
    lift: [0.03, 0.02, 0.07],
    sideK: 0.72,
    term: 0.14,
    bounce: [0.02, 0, 0.04],
    sat: 1.02,
    charTint: [0.84, 0.82, 0.98],
    charShade: 0.64,
    charGrad: 0.12,
    bodyGrad: 0.28,
    sideTint: [0.82, 0.74, 0.96],
    castShadow: true,
  }),
  noir_rim: Object.freeze({
    lit: [0.9, 0.94, 1.28],
    shade: [0.15, 0.15, 0.3],
    lift: [0.025, 0.02, 0.06],
    sideK: 0.72,
    term: 0.14,
    bounce: [0.01, 0, 0.03],
    sat: 0.98,
    charTint: [0.82, 0.82, 0.96],
    charShade: 0.62,
    charGrad: 0.12,
    bodyGrad: 0.28,
    sideTint: [0.8, 0.74, 0.96],
    castShadow: true,
  }),
  flicker: Object.freeze({
    lit: [0.88, 0.94, 1.16],
    shade: [0.16, 0.18, 0.28],
    lift: [0.02, 0.02, 0.05],
    sideK: 0.72,
    term: 0.14,
    bounce: [0, 0, 0],
    sat: 0.88,
    charTint: [0.82, 0.88, 0.98],
    charShade: 0.6,
    charGrad: 0.12,
    bodyGrad: 0.26,
    sideTint: [0.78, 0.82, 0.96],
    castShadow: true,
  }),
  "dim-backlit": Object.freeze({
    lit: [0.76, 0.84, 1.02],
    shade: [0.14, 0.16, 0.26],
    lift: [0.02, 0.02, 0.04],
    sideK: 0.7,
    term: 0.12,
    bounce: [0, 0, 0],
    sat: 0.86,
    charTint: [0.78, 0.82, 0.9],
    charShade: 0.58,
    charGrad: 0.12,
    bodyGrad: 0.28,
    sideTint: [0.8, 0.84, 0.95],
    castShadow: true,
  }),
});

export const CARD_SHADE_CONSTANTS = Object.freeze({
  gradK: 5.5,
  gradKB: 1.6,
  tintK: 0.55,
  norm: 0.7,
  gain: 1.03,
});

const CARD_SHADE_COMMON_DECL = /* glsl */ `#include <common>
uniform vec3 uCharTint;
uniform float uCharShade;
uniform float uGrad;
uniform float uBodyGrad;
uniform vec3 uSideTint;
uniform float uGradK;
uniform float uGradKB;
uniform float uTintK;
uniform float uNorm;
uniform float uGain;
uniform float uSunDirX;
uniform float uUseCustomSunX;`;

const CARD_SHADE_FRAGMENT = /* glsl */ `
vec3 tintK = mix( vec3( 1.0 ), uCharTint, uTintK );
tintK /= pow( max( dot( tintK, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.2 ), uNorm );
vec3 outgoingLight = diffuseColor.rgb * tintK;
{
	float sunVx = uSunDirX;
	vec3 sunV = normalize( vec3( sunVx, 0.6, 0.4 ) );
	#if NUM_DIR_LIGHTS > 0
		sunV = directionalLights[ 0 ].direction;
		if ( uUseCustomSunX < 0.5 ) {
			sunVx = sunV.x;
		}
	#endif
	vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
	#ifdef USE_MAP
		vec2 cardUv = vMapUv;
		float uvFlip = sign( dFdx( vMapUv.x ) + 1e-7 );
	#elif defined( USE_UV )
		vec2 cardUv = vUv;
		float uvFlip = sign( dFdx( vUv.x ) + 1e-7 );
	#else
		vec2 cardUv = vec2( 0.5, 0.66 );
		float uvFlip = 1.0;
	#endif
	float side = sign( sunVx ) * smoothstep( 0.0, 0.35, abs( sunVx ) );
	float head = smoothstep( 0.51, 0.57, cardUv.y );
	float hw = mix( 0.095, 0.075, head );
	float uu = clamp( ( cardUv.x - 0.5 ) / hw, -1.0, 1.0 ) * uvFlip;
	float t = uu * side;
	float g = mix( uBodyGrad * uGradKB, min( uGrad * uGradK, 0.4 ), head );
	float dark = smoothstep( -0.15, 0.9, -t );
	vec3 sideK = mix( vec3( 1.0 ), uSideTint, dark * clamp( g / max( min( uGrad * uGradK, 0.4 ), 1e-3 ), 0.0, 1.5 ) * 0.5 );
	float top = 1.0 + 0.05 * clamp( ( cardUv.y - 0.66 ) / 0.11, -1.0, 1.0 ) * clamp( dot( sunV, upV ) * 2.0, 0.0, 1.0 ) * head;
	float lift = 1.0 + 0.04 * smoothstep( 0.0, 0.9, t );
	outgoingLight *= mix( uCharShade, 1.0, sunVis ) * ( 1.0 - g * dark ) * sideK * top * lift * uGain;
}`;

const DARK_MOODS = new Set(["dread", "horror", "hollow"]);
const DRAMATIC_MOODS = new Set(["dread", "horror", "tense", "urgent", "warm"]);

function makeVec3(THREE, x, y, z) {
  return THREE?.Vector3 ? new THREE.Vector3(x, y, z) : { x, y, z };
}

function setVec3(v, x, y, z) {
  if (typeof v?.set === "function") {
    v.set(x, y, z);
  } else if (v && typeof v === "object") {
    v.x = x;
    v.y = y;
    v.z = z;
  }
}

/**
 * Resolve `cardShade` uniform settings for a given `{ lighting, mood }` pair.
 */
export function resolveCardShadeSettings({ lighting = null, mood = "calm" } = {}) {
  const base = MOOD_TOON_PALETTES[mood] || MOOD_TOON_PALETTES.calm;
  const override = lighting ? LIGHTING_TOON_OVERRIDES[lighting] || null : null;
  if (!override) {
    return {
      charTint: base.charTint,
      charShade: base.charShade,
      charGrad: base.charGrad,
      bodyGrad: base.bodyGrad,
      sideTint: base.sideTint,
    };
  }
  const isDarkMood = DARK_MOODS.has(mood);
  return {
    charTint: override.charTint,
    charShade: isDarkMood ? Math.min(base.charShade, override.charShade) : override.charShade,
    charGrad: override.charGrad,
    bodyGrad: override.bodyGrad,
    sideTint: override.sideTint,
  };
}

/**
 * Decide whether a 2D billboard card should cast a 3D silhouette shadow under `{ lighting, mood }`.
 * Low-sun and dramatic presets cast elongated card shadows; bright overhead presets rely on the multiply contact blob.
 */
export function shouldBillboardCastShadow({ lighting = null, mood = "calm" } = {}) {
  const override = lighting ? LIGHTING_TOON_OVERRIDES[lighting] || null : null;
  if (override) {
    return DARK_MOODS.has(mood) ? true : Boolean(override.castShadow);
  }
  return DRAMATIC_MOODS.has(mood);
}

/**
 * Capture directional light 0 shadow visibility into `sunVis` inside Three.js `<lights_fragment_begin>`.
 */
export function buildLightsFragmentBeginWithSunVis(THREE) {
  const raw = THREE?.ShaderChunk?.lights_fragment_begin || FALLBACK_LIGHTS_FRAGMENT_BEGIN;
  const patched = raw
    .replace(
      "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]",
      "sunVis = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]"
    )
    .replace(
      "vDirectionalShadowCoord[ i ] ) : 1.0;",
      "vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\tdirectLight.color *= sunVis;"
    );
  if (!patched.includes("directLight.color *= sunVis")) {
    return "#include <lights_fragment_begin>";
  }
  return patched;
}

/**
 * Patch a `THREE.MeshLambertMaterial` with the cel-shaded `cardShade` shader.
 * Eliminates flat-quad `N·L`, `indirectDiffuse`, and `RoomEnvironment` IBL while preserving shadow reception (`sunVis`).
 */
export function applyCardShadeShader(mat, opts = {}) {
  if (!mat) return mat;
  const THREE = opts?.THREE || null;
  const initCfg = resolveCardShadeSettings({ lighting: opts?.lighting, mood: opts?.mood || "calm" });

  if (mat.emissive) {
    if (typeof mat.emissive.setHex === "function") mat.emissive.setHex(0x000000);
    else if (typeof mat.emissive.set === "function") mat.emissive.set(0x000000);
  }
  if ("emissiveIntensity" in mat) mat.emissiveIntensity = 0;
  if ("emissiveMap" in mat) mat.emissiveMap = null;
  if ("envMap" in mat) mat.envMap = null;
  if ("alphaToCoverage" in mat) mat.alphaToCoverage = false;

  const hasCustomSunX = typeof opts?.sunDirViewX === "number" && Number.isFinite(opts.sunDirViewX);
  const uniforms = {
    uCharTint: { value: makeVec3(THREE, ...initCfg.charTint) },
    uCharShade: { value: Number(opts?.charShade ?? initCfg.charShade) },
    uGrad: { value: Number(opts?.charGrad ?? initCfg.charGrad) },
    uBodyGrad: { value: Number(opts?.bodyGrad ?? initCfg.bodyGrad) },
    uSideTint: { value: makeVec3(THREE, ...initCfg.sideTint) },
    uGradK: { value: Number(opts?.gradK ?? CARD_SHADE_CONSTANTS.gradK) },
    uGradKB: { value: Number(opts?.gradKB ?? CARD_SHADE_CONSTANTS.gradKB) },
    uTintK: { value: Number(opts?.tintK ?? CARD_SHADE_CONSTANTS.tintK) },
    uNorm: { value: Number(opts?.norm ?? CARD_SHADE_CONSTANTS.norm) },
    uGain: { value: Number(opts?.gain ?? CARD_SHADE_CONSTANTS.gain) },
    uSunDirX: { value: hasCustomSunX ? opts.sunDirViewX : 0.6 },
    uUseCustomSunX: { value: hasCustomSunX ? 1.0 : 0.0 },
  };

  mat.userData = mat.userData || {};
  mat.userData.cardShadeUniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const lfbChunk = buildLightsFragmentBeginWithSunVis(THREE);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", CARD_SHADE_COMMON_DECL)
      .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\n" + lfbChunk)
      .replace(
        "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;",
        CARD_SHADE_FRAGMENT
      );
  };
  mat.customProgramCacheKey = () => "cardShade_2din3d_v1";
  mat.needsUpdate = true;
  return mat;
}

/**
 * Update `cardShade` uniforms on a patched material cleanly each `seek()`.
 */
export function updateCardShadeUniforms(mat, { lighting = null, mood = "calm", sunDirViewX } = {}) {
  const uniforms = mat?.userData?.cardShadeUniforms;
  if (!uniforms) return false;

  const cfg = resolveCardShadeSettings({ lighting, mood });
  setVec3(uniforms.uCharTint.value, ...cfg.charTint);
  uniforms.uCharShade.value = cfg.charShade;
  uniforms.uGrad.value = cfg.charGrad;
  uniforms.uBodyGrad.value = cfg.bodyGrad;
  setVec3(uniforms.uSideTint.value, ...cfg.sideTint);

  if (typeof sunDirViewX === "number" && Number.isFinite(sunDirViewX)) {
    uniforms.uSunDirX.value = sunDirViewX;
    uniforms.uUseCustomSunX.value = 1.0;
  } else if (sunDirViewX === null) {
    uniforms.uUseCustomSunX.value = 0.0;
  }
  return true;
}

const TWO_TONE_COMMON_DECL = /* glsl */ `#include <common>
uniform vec3 uLitCol;
uniform vec3 uShadeCol;
uniform vec3 uShadeLift;
uniform vec3 uBounce;
uniform float uSideK;
uniform float uTerm;
uniform float uSat;`;

const TWO_TONE_DIFFUSE_CORE = /* glsl */ `
vec3 upV = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
vec3 sunV = normalize( ( viewMatrix * vec4( 0.45, 0.72, 0.52, 0.0 ) ).xyz );
#if NUM_DIR_LIGHTS > 0
	sunV = normalize( directionalLights[ 0 ].direction );
#endif
float ndl = max( dot( geometryNormal, sunV ), 0.0 );
float sunTerm = sunVis * smoothstep( 0.0, max( uTerm, 0.001 ), ndl );
float skyK = mix( uSideK, 1.0, 0.5 + 0.5 * dot( geometryNormal, upV ) );
vec3 toonCol = diffuseColor.rgb * mix( uShadeCol, uLitCol, sunTerm ) * skyK + uShadeLift;
toonCol += diffuseColor.rgb * uBounce * max( -dot( geometryNormal, upV ), 0.0 );
float toonLuma = dot( toonCol, vec3( 0.2126, 0.7152, 0.0722 ) );
toonCol = mix( vec3( toonLuma ), toonCol, uSat );`;

const TWO_TONE_STD_OUTGOING = /* glsl */ `${TWO_TONE_DIFFUSE_CORE}
float metalKeep = step( 0.45, metalnessFactor );
vec3 finalDiffuse = toonCol * mix( 1.0, max( 0.2, 1.0 - metalnessFactor ), metalKeep ) + localDirectDiffuse * 0.45;
vec3 outgoingLight = finalDiffuse + totalSpecular * metalKeep + totalEmissiveRadiance;`;

const TWO_TONE_LAMBERT_OUTGOING = /* glsl */ `${TWO_TONE_DIFFUSE_CORE}
vec3 outgoingLight = toonCol + localDirectDiffuse * 0.45 + totalEmissiveRadiance;`;

const TWO_TONE_PHONG_OUTGOING = /* glsl */ `${TWO_TONE_DIFFUSE_CORE}
vec3 outgoingLight = toonCol + localDirectDiffuse * 0.45 + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;`;

const STD_DAY_LIGHTING = new Set(["studio-key", "studio_soft", "overcast"]);

/**
 * Resolve two-tone world shader settings for a given `{ lighting, mood }` pair.
 */
export function resolveTwoToneSettings({ lighting = null, mood = "calm" } = {}) {
  const base = MOOD_TOON_PALETTES[mood] || MOOD_TOON_PALETTES.calm;
  const override = lighting ? LIGHTING_TOON_OVERRIDES[lighting] || null : null;
  if (!override) {
    return {
      lit: base.lit,
      shade: base.shade,
      lift: base.lift,
      sideK: base.sideK,
      term: base.term,
      bounce: base.bounce,
      sat: base.sat,
    };
  }
  if (DARK_MOODS.has(mood) && STD_DAY_LIGHTING.has(lighting)) {
    return {
      lit: base.lit,
      shade: base.shade,
      lift: base.lift,
      sideK: base.sideK,
      term: base.term,
      bounce: base.bounce,
      sat: base.sat,
    };
  }
  return {
    lit: override.lit || base.lit,
    shade: override.shade || base.shade,
    lift: override.lift || base.lift,
    sideK: override.sideK ?? base.sideK,
    term: override.term ?? base.term,
    bounce: override.bounce || base.bounce,
    sat: override.sat ?? base.sat,
  };
}

/**
 * Capture `sunVis` and local Point/Spot `localDirectDiffuse` inside `<lights_fragment_begin>`.
 */
export function buildLightsFragmentBeginForTwoTone(THREE) {
  const chunk = buildLightsFragmentBeginWithSunVis(THREE);
  if (chunk === "#include <lights_fragment_begin>") {
    return chunk;
  }
  const dirMarker = "#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )";
  if (chunk.includes(dirMarker)) {
    return chunk.replace(dirMarker, `localDirectDiffuse = reflectedLight.directDiffuse;\n${dirMarker}`);
  }
  return chunk;
}

/**
 * Patch a `MeshStandardMaterial` / `MeshLambertMaterial` / `MeshPhongMaterial` with
 * stylized two-tone world shading while preserving specular on metals (`metalness >= 0.45`) and Phong.
 */
export function applyTwoToneWorldShader(mat, opts = {}) {
  if (!mat) return mat;
  mat.userData = mat.userData || {};
  if (mat.userData.cardShadeUniforms || mat.userData.noInk) return mat;
  if (
    mat.isShaderMaterial ||
    mat.isRawShaderMaterial ||
    mat.isMeshBasicMaterial ||
    mat.isMeshDepthMaterial ||
    mat.isMeshDistanceMaterial ||
    mat.isMeshNormalMaterial ||
    mat.isPointsMaterial ||
    mat.isLineBasicMaterial ||
    mat.isLineDashedMaterial ||
    mat.isSpriteMaterial ||
    mat.isShadowMaterial
  ) {
    return mat;
  }
  const isSupported = mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial;
  if (!isSupported) return mat;

  if (mat.userData.twoToneWorldPatched && mat.userData.twoToneUniforms) {
    updateTwoToneUniforms(mat, { lighting: opts?.lighting, mood: opts?.mood });
    return mat;
  }

  const THREE = opts?.THREE || null;
  const initCfg = resolveTwoToneSettings({
    lighting: opts?.lighting ?? null,
    mood: opts?.mood || "calm",
  });

  const uniforms = {
    uLitCol: { value: makeVec3(THREE, ...initCfg.lit) },
    uShadeCol: { value: makeVec3(THREE, ...initCfg.shade) },
    uShadeLift: { value: makeVec3(THREE, ...initCfg.lift) },
    uBounce: { value: makeVec3(THREE, ...initCfg.bounce) },
    uSideK: { value: Number(opts?.sideK ?? initCfg.sideK) },
    uTerm: { value: Number(opts?.term ?? initCfg.term) },
    uSat: { value: Number(opts?.sat ?? initCfg.sat) },
  };

  mat.userData.twoToneUniforms = uniforms;
  mat.userData.twoToneWorldPatched = true;

  const prevOnBeforeCompile = typeof mat.onBeforeCompile === "function" ? mat.onBeforeCompile : null;
  const prevCacheKey = typeof mat.customProgramCacheKey === "function" ? mat.customProgramCacheKey.bind(mat) : null;
  const variantTag = mat.isMeshLambertMaterial ? "lambert" : mat.isMeshPhongMaterial ? "phong" : "std";

  mat.onBeforeCompile = (shader, renderer) => {
    if (prevOnBeforeCompile) prevOnBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const lfbChunk = buildLightsFragmentBeginForTwoTone(THREE);
    let frag = shader.fragmentShader
      .replace("#include <common>", TWO_TONE_COMMON_DECL)
      .replace("#include <lights_fragment_begin>", "float sunVis = 1.0;\nvec3 localDirectDiffuse = vec3( 0.0 );\n" + lfbChunk);

    const stdTarget = "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;";
    const lambertTarget = "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;";
    const phongTarget = "vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;";

    if (frag.includes(stdTarget)) {
      frag = frag.replace(stdTarget, TWO_TONE_STD_OUTGOING);
    } else if (frag.includes(phongTarget)) {
      frag = frag.replace(phongTarget, TWO_TONE_PHONG_OUTGOING);
    } else if (frag.includes(lambertTarget)) {
      frag = frag.replace(lambertTarget, TWO_TONE_LAMBERT_OUTGOING);
    }

    shader.fragmentShader = frag;
  };
  mat.customProgramCacheKey = () => {
    const baseKey = `twoToneWorld_2din3d_${variantTag}_v1`;
    return prevCacheKey ? `${prevCacheKey()}|${baseKey}` : baseKey;
  };
  mat.needsUpdate = true;
  return mat;
}

/**
 * Update two-tone world shader uniforms on a patched material when mood/lighting changes.
 */
export function updateTwoToneUniforms(mat, { lighting = null, mood = "calm" } = {}) {
  const uniforms = mat?.userData?.twoToneUniforms;
  if (!uniforms) return false;

  const cfg = resolveTwoToneSettings({ lighting, mood });
  setVec3(uniforms.uLitCol.value, ...cfg.lit);
  setVec3(uniforms.uShadeCol.value, ...cfg.shade);
  setVec3(uniforms.uShadeLift.value, ...cfg.lift);
  setVec3(uniforms.uBounce.value, ...cfg.bounce);
  uniforms.uSideK.value = cfg.sideK;
  uniforms.uTerm.value = cfg.term;
  uniforms.uSat.value = cfg.sat;
  return true;
}
