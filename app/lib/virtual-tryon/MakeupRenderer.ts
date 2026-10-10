/** A look (list of layers) -> composite-shader uniform arrays, ordered bottom to top. */
import { ENCODERS, FINISH_ID, TYPE_ID } from "./renderers";
import { MAX_LAYERS } from "./shaders";
import { LAYER_ORDER, type LookLayer, type MakeupCategory } from "./types";

const srgbToLinear = (value: number) => Math.pow(Math.max(0, value) / 255, 2.2);

export type LayerUniforms = { count: number; type: Int32Array; finish: Int32Array; color: Float32Array; amount: Float32Array; param: Float32Array };

export function encodeLook(layers: LookLayer[]): LayerUniforms {
  const out: LayerUniforms = {
    count: 0,
    type: new Int32Array(MAX_LAYERS),
    finish: new Int32Array(MAX_LAYERS),
    color: new Float32Array(MAX_LAYERS * 3),
    amount: new Float32Array(MAX_LAYERS),
    param: new Float32Array(MAX_LAYERS * 4),
  };
  const sorted = [...layers].sort((a, b) => LAYER_ORDER.indexOf(a.product.category) - LAYER_ORDER.indexOf(b.product.category));
  for (const layer of sorted.slice(0, MAX_LAYERS)) {
    const i = out.count;
    const encoded = ENCODERS[layer.product.category](layer);
    out.type[i] = TYPE_ID[layer.product.category];
    out.finish[i] = FINISH_ID[layer.product.finish] ?? 1;
    const [r, g, b] = layer.product.rgb;
    out.color.set([srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)], i * 3);
    out.amount[i] = Math.max(0, encoded.amount);
    out.param.set(encoded.param, i * 4);
    out.count += 1;
  }
  return out;
}

/** The mask regions a look needs, so unused masks are never drawn. */
export function categoriesOf(layers: LookLayer[]): Set<MakeupCategory> {
  return new Set(layers.map((layer) => layer.product.category));
}
