/**
 * GLSL (WebGL 2 / GLSL ES 3.00). Texture convention everywhere: texel row 0 is the TOP of the image, so
 * image-space uv = (x, 1 - y) only when drawing to the screen.
 *
 * Makeup is not painted as flat colour. Every blend works in linear light and keeps the pixel's own
 * luminance structure: lip lines, pores, wrinkles, shadows and highlights stay where the camera saw them.
 */

export const VERTEX = /* glsl */ `#version 300 es
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

/** Separable Gaussian: 13 taps spread over +-3 sigma. `uStep` is one texel along the blur axis. */
export const BLUR = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uInput;
uniform vec2 uStep;
uniform float uSigma;
void main() {
  if (uSigma < 0.4) { outColor = texture(uInput, vUv); return; }
  float spacing = uSigma * 0.5;
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int i = -6; i <= 6; i++) {
    float x = float(i) * spacing;
    float w = exp(-(x * x) / (2.0 * uSigma * uSigma));
    sum += texture(uInput, vUv + uStep * x) * w;
    total += w;
  }
  outColor = sum / total;
}`;

export const MAX_LAYERS = 16;

// Layer type ids (must match MakeupRenderer.TYPE_ID) and finish ids (FINISH_ID).
export const COMPOSITE = /* glsl */ `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uFrame;
uniform sampler2D uLow;
uniform sampler2D uM0;
uniform sampler2D uM1;
uniform sampler2D uM2;
uniform sampler2D uM3;
uniform sampler2D uM4;
uniform bool uHasFace;
uniform bool uMirror;
uniform float uSplit;
uniform vec3 uSkin;      // mean skin colour (linear) sampled from the cheeks
uniform float uLipLum;   // mean lip luminance (linear)
uniform vec4 uEyeR;      // right eye inner.xy, outer.xy (image uv)
uniform vec4 uEyeL;
uniform vec2 uResolution;

uniform int uCount;
uniform int uType[${MAX_LAYERS}];
uniform int uFinish[${MAX_LAYERS}];
uniform vec3 uColor[${MAX_LAYERS}];
uniform float uAmount[${MAX_LAYERS}];
uniform vec4 uParam[${MAX_LAYERS}];

vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(max(c, 0.0), vec3(1.0 / 2.2)); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// Recolour to 'shade' while keeping this pixel's brightness relative to 'refLum'.
vec3 relight(vec3 shade, float lum, float refLum, float contrast) {
  float ratio = pow(max(lum, 1e-4) / max(refLum, 1e-4), contrast);
  return shade * ratio;
}

// Hue/saturation of the shade at this pixel's own luminance: a tint that never flattens shading.
vec3 tint(vec3 c, vec3 shade, float keep) {
  float l = luma(c);
  vec3 sameLum = shade * (l / max(luma(shade), 1e-4));
  return mix(shade, sameLum, keep);
}

// Share of the eye's width from the inner (0) to the outer (1) corner, for eyeshadow zones.
float eyeT(vec2 p) {
  vec2 inR = uEyeR.xy, outR = uEyeR.zw, inL = uEyeL.xy, outL = uEyeL.zw;
  vec2 cR = (inR + outR) * 0.5, cL = (inL + outL) * 0.5;
  bool right = distance(p, cR) < distance(p, cL);
  vec2 a = right ? inR : inL;
  vec2 b = right ? outR : outL;
  vec2 ab = b - a;
  return clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), -0.2, 1.3);
}

float zoneWeight(int zone, vec2 p) {
  if (zone == 0) return 1.0;                                     // whole lid
  float t = eyeT(p);
  if (zone == 1) return 1.0 - smoothstep(0.22, 0.5, t);          // inner corner
  if (zone == 2) return smoothstep(0.12, 0.38, t) * (1.0 - smoothstep(0.62, 0.88, t)); // centre lid
  if (zone == 3) return smoothstep(0.5, 0.78, t);                // outer corner
  return 1.0;
}

void main() {
  vec2 screen = vUv;
  vec2 uv = vec2(uMirror ? 1.0 - screen.x : screen.x, 1.0 - screen.y);
  vec3 original = texture(uFrame, uv).rgb;
  if (!uHasFace || uCount == 0 || screen.x < uSplit) { outColor = vec4(original, 1.0); return; }

  vec3 c = toLinear(original);
  vec3 low = toLinear(texture(uLow, uv).rgb);
  vec4 m0 = texture(uM0, uv);
  vec4 m1 = texture(uM1, uv);
  vec4 m2 = texture(uM2, uv);
  vec4 m3 = texture(uM3, uv);
  vec4 m4 = texture(uM4, uv);

  float skinLum = max(luma(uSkin), 1e-3);
  // Skin likeness: complexion products fade out on hair, glasses and shadows that are not skin.
  vec3 chroma = c / max(luma(c), 1e-3);
  vec3 skinChroma = uSkin / skinLum;
  float chromaDist = distance(chroma, skinChroma);
  float lumRatio = luma(c) / skinLum;
  float skinGate = (1.0 - smoothstep(0.35, 0.9, chromaDist)) * smoothstep(0.12, 0.35, lumRatio) * (1.0 - smoothstep(2.4, 3.2, lumRatio));
  float spark = step(0.985, hash(floor(gl_FragCoord.xy * 0.5))) * 0.45;

  for (int i = 0; i < ${MAX_LAYERS}; i++) {
    if (i >= uCount) break;
    int type = uType[i];
    int finish = uFinish[i];
    vec3 shade = uColor[i];
    float amount = uAmount[i];
    vec4 param = uParam[i];
    float l = luma(c);

    if (type == 0 || type == 1) {
      // Foundation (skin mask) / concealer (under-eye and centre-face mask): swap the low-frequency tone for
      // the shade, keep the high-frequency detail (texture) on top.
      float mask = type == 0 ? m2.r : m4.g;
      float a = clamp(mask * amount * skinGate, 0.0, 1.0);
      if (a <= 0.001) continue;
      vec3 detail = c - low;
      float lowLum = luma(low);
      float targetLum = type == 0 ? lowLum : mix(lowLum, max(lowLum, skinLum * 1.06), 0.8);
      vec3 target = shade * (targetLum / max(luma(shade), 1e-4));
      target = mix(target, shade * (lowLum / max(luma(shade), 1e-4)) * 0.97 + shade * 0.03, 0.2);
      // Coverage evens the tone and softens (but never erases) texture.
      float soften = type == 0 ? 0.35 : 0.25;
      vec3 result = mix(low, target, a) + detail * (1.0 - soften * a);
      if (finish == 0) {                                            // matte: tame shine
        float shine = max(l / max(lowLum, 1e-4) - 1.1, 0.0);
        result -= low * shine * 0.5 * a;
      } else if (finish == 8 || finish == 5) {                      // dewy / luminous: a soft glow
        result += target * smoothstep(0.9, 1.6, l / skinLum) * 0.12 * a;
      }
      c = result;
    } else if (type == 2 || type == 3) {
      // Contour / bronzer: shade the skin toward the product, darker where it is laid down.
      float a = clamp((type == 2 ? m3.g : m3.b) * amount * mix(1.0, skinGate, 0.7), 0.0, 1.0);
      if (a <= 0.001) continue;
      vec3 ratio = clamp(shade / max(uSkin, vec3(1e-3)), vec3(0.25), vec3(1.3));
      vec3 shaded = c * ratio;
      c = mix(c, mix(shaded, tint(c, shade, 0.8) * min(1.0, luma(shade) / skinLum), type == 3 ? 0.35 : 0.1), a * (type == 2 ? 0.75 : 0.65));
    } else if (type == 4) {
      // Blush: powder sits on the skin, cream and liquid melt into it.
      float a = clamp(m3.r * amount * mix(1.0, skinGate, 0.6), 0.0, 1.0);
      if (a <= 0.001) continue;
      vec3 flush = mix(tint(c, shade, 0.7), c * clamp(shade / max(uSkin, vec3(1e-3)), 0.3, 1.25), 0.45);
      c = mix(c, flush, a);
      if (finish == 8 || finish == 2) c += shade * smoothstep(1.0, 1.6, l / skinLum) * 0.08 * a;
    } else if (type == 5) {
      // Highlighter: light added where light already falls, with shimmer.
      float a = clamp(m4.r * amount * mix(1.0, skinGate, 0.5), 0.0, 1.0);
      if (a <= 0.001) continue;
      float gain = 0.25 + 0.75 * smoothstep(0.4, 1.4, l / skinLum);
      float shimmer = param.x;
      c += shade * a * 0.42 * gain * (1.0 + shimmer * 2.5 * spark);
      c = mix(c, c * (1.0 + 0.15 * a * shimmer), gain);
    } else if (type == 6) {
      // Eyeshadow: lid or crease, optionally one zone of the lid.
      int zone = int(param.x + 0.5);
      float mask = zone == 4 ? m2.b : m2.g * zoneWeight(zone, uv);
      float a = clamp(mask * amount, 0.0, 1.0);
      if (a <= 0.001) continue;
      vec3 target = mix(tint(c, shade, 0.55), shade * (0.55 + 0.6 * l / skinLum), 0.35);
      if (finish == 5 || finish == 4) {
        target += shade * spark * 0.9 + mix(vec3(1.0), shade, 0.6) * smoothstep(0.8, 1.4, l / skinLum) * (finish == 4 ? 0.35 : 0.2);
      }
      c = mix(c, target, a * 0.85);
    } else if (type == 7) {
      // Eyeliner: dense pigment on the lash line (+ a smoked haze for the smokey style).
      float a = clamp((m0.b + m4.b * 0.6) * amount, 0.0, 1.0);
      if (a <= 0.001) continue;
      c = mix(c, shade * (0.75 + 0.5 * min(l / skinLum, 1.5)), a);
    } else if (type == 8) {
      // Mascara: darken and thicken the lashes.
      float a = clamp(m1.r * amount, 0.0, 1.0);
      if (a <= 0.001) continue;
      c = mix(c, shade * (0.55 + 0.45 * min(l / skinLum, 1.0)), a);
    } else if (type == 9) {
      // Brows: pencil defines the hairs, powder fills between them, gel mostly tints the hairs.
      float a = clamp(m1.g * amount, 0.0, 1.0);
      if (a <= 0.001) continue;
      float hair = 1.0 - smoothstep(0.45, 0.95, l / skinLum);
      float fill = param.x < 0.5 ? 0.45 : (param.x < 1.5 ? 0.15 : 0.7); // pencil, gel, powder
      float definition = param.y;
      float cover = mix(hair, 1.0, fill) * mix(0.8, 1.15, definition);
      vec3 target = shade * (0.6 + 0.5 * min(l / skinLum, 1.2));
      // A brow product colours hair, it cannot bleach it: never end up lighter than the pixel already is.
      target *= min(1.0, max(l * 1.1, 1e-4) / max(luma(target), 1e-4));
      c = mix(c, target, clamp(a * cover, 0.0, 1.0));
    } else if (type >= 10) {
      // Lips: lipliner (10) on the lip edge, lipstick (11) and gloss (12) over the lip mask. Teeth that show
      // inside a mouth mask edge are bright and unsaturated: they are held back.
      float mask = type == 10 ? m0.g : m0.r;
      float mx = max(c.r, max(c.g, c.b));
      float sat = (mx - min(c.r, min(c.g, c.b))) / max(mx, 1e-4);
      float teeth = smoothstep(1.6, 2.4, l / max(uLipLum, 1e-3)) * (1.0 - smoothstep(0.18, 0.35, sat));
      float a = clamp(mask * amount * (1.0 - teeth), 0.0, 1.0);
      if (a <= 0.001) continue;
      float ratio = l / max(uLipLum, 1e-4);
      float contrast = finish == 0 ? 0.75 : (finish == 1 ? 0.9 : (finish == 3 ? 1.1 : 1.0));
      float shaped = finish == 0 ? min(ratio, 1.08) : ratio;         // matte: no highlight survives
      vec3 target = shade * pow(max(shaped, 1e-4), contrast);
      float highlight = smoothstep(1.12, 1.7, ratio);
      if (type == 12 || finish == 3) {
        // Gloss: a sheer wash of colour and a wet specular highlight.
        target = mix(c, target, type == 12 ? 0.65 : 0.85);
        target += vec3(1.0) * highlight * 0.55 + vec3(1.0) * smoothstep(1.0, 1.35, ratio) * 0.08;
      } else if (finish == 4) {
        // Metallic: highlights take the shade's own colour, plus fine sparkle.
        target += mix(vec3(1.0), shade, 0.55) * highlight * 0.45 + shade * spark * 0.5;
      } else if (finish == 5) {
        target += shade * spark * 0.6;
      } else if (finish == 1 || finish == 2) {
        target += vec3(1.0) * highlight * (finish == 1 ? 0.12 : 0.18);
      }
      c = mix(c, target, a);
    }
  }
  outColor = vec4(toSrgb(c), 1.0);
}`;
