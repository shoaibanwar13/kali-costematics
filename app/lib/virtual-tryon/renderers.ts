/**
 * Per-category layer encoders. Each turns one LookLayer into the numbers its branch of the composite shader
 * reads (shaders.ts). Improving one effect means changing its encoder and its shader branch only.
 */
import type { Finish, LookLayer, MakeupCategory } from "./types";

export const TYPE_ID: Record<MakeupCategory, number> = {
  foundation: 0,
  concealer: 1,
  contour: 2,
  bronzer: 3,
  blush: 4,
  highlighter: 5,
  eyeshadow: 6,
  eyeliner: 7,
  mascara: 8,
  brows: 9,
  lipliner: 10,
  lipstick: 11,
  lipgloss: 12,
};

export const FINISH_ID: Record<Finish, number> = { matte: 0, satin: 1, cream: 2, gloss: 3, metallic: 4, shimmer: 5, sheer: 6, natural: 7, dewy: 8 };

const ZONE_ID = { lid: 0, inner: 1, center: 2, outer: 3, crease: 4 } as const;
const BROW_ID = { pencil: 0, gel: 1, powder: 2 } as const;

/** What a layer contributes to the shader: strength (0-1+) and four free parameters. */
export type Encoded = { amount: number; param: [number, number, number, number] };

export type LayerEncoder = (layer: LookLayer) => Encoded;

const strength = (layer: LookLayer) => layer.product.opacity * layer.options.intensity;

export const LipstickRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [0, 0, 0, 0] });
export const FoundationRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [0, 0, 0, 0] });
export const BlushRenderer: LayerEncoder = (layer) => ({
  // Liquid blush is sheerer per pass; the mask already carries the texture's falloff.
  amount: strength(layer) * (layer.options.blush === "liquid" ? 0.85 : 1),
  param: [0, 0, 0, 0],
});
export const EyeshadowRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [ZONE_ID[layer.options.zone ?? "lid"], 0, 0, 0] });
export const EyelinerRenderer: LayerEncoder = (layer) => ({ amount: Math.min(1, strength(layer) * 1.05), param: [0, 0, 0, 0] });
export const ContourRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [0, 0, 0, 0] });
export const HighlighterRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [layer.options.shimmer ?? 0.6, 0, 0, 0] });
export const BrowRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [BROW_ID[layer.options.brow ?? "pencil"], layer.options.shimmer ?? 0.5, 0, 0] });
export const PlainRenderer: LayerEncoder = (layer) => ({ amount: strength(layer), param: [0, 0, 0, 0] });

export const ENCODERS: Record<MakeupCategory, LayerEncoder> = {
  lipstick: LipstickRenderer,
  lipgloss: LipstickRenderer,
  lipliner: LipstickRenderer,
  foundation: FoundationRenderer,
  concealer: FoundationRenderer,
  blush: BlushRenderer,
  bronzer: ContourRenderer,
  contour: ContourRenderer,
  highlighter: HighlighterRenderer,
  eyeshadow: EyeshadowRenderer,
  eyeliner: EyelinerRenderer,
  mascara: PlainRenderer,
  brows: BrowRenderer,
};
