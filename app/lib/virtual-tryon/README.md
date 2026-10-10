# Virtual try-on engine

Real-time virtual makeup for the Kali storefront and app. Face tracking, masks and rendering all run in
the browser. No camera frame, photo or landmark leaves the device.

## Using it

| Where | How |
| --- | --- |
| Product page | **Try it on** opens the studio as a dialog on that product and shade. Every makeup product has it. |
| `/try-on` | The whole-look studio. |
| `/try-on/{slug}?shade=%23a6192e` | The studio, opened on one product and shade. |
| Kali app | The Shade tab's **Open try-on**, and each makeup product's **Try it on**, open these pages in the app's WebView (`?embed=app`). Add to bag and Add all to bag go into the app's own bag. |

**Debug mode.** Add `?debug=tryon` to a try-on URL while running `next dev`. It shows the landmarks, the lip, eye and face polygons, fps, detection and render times, and the skin and lip readings. It is off in production builds.

## Pipeline (per camera frame)

1. **Frame upload, then detection.** `FaceDetectionEngine` runs MediaPipe Face Landmarker on the GPU, falling back to the CPU; the landmarks it returns are `NormalizedLandmark[]`.
   - **One frame.** `TryOnSession` uploads the frame texture first and detects immediately after, so the frame shown and the landmarks come from the same video frame.
   - **Faces.** Up to two faces are found, so the session can warn about a second face.
   - **Smoothing.** A One-Euro filter removes jitter without adding lag.
2. **Masks.** `MaskGenerator` rasterises only the regions the current look uses.
   - **Channels.** One region per channel, spread across 5 canvases at up to 768 px (448 on slow devices).
   - **Holes.** Even-odd holes keep lipstick off the teeth and foundation off the eyes, brows, lips and nostrils.
3. **GPU passes.** `WebGLRenderer` runs everything on WebGL 2.
   - **Feathering.** Each mask gets a separable Gaussian blur scaled to face width.
   - **Low pass.** A blurred copy of the frame gives the low-frequency skin tone.
4. **Composite.** One fragment shader (`shaders.ts`) blends every layer bottom-to-top in the order set by `LAYER_ORDER`. Blending happens in linear light and keeps each pixel's own luminance, so pores, lip lines, wrinkles, shadows and highlights survive.

| Category | Blend |
| --- | --- |
| Foundation, concealer | Replace the low-frequency tone and keep the high-frequency detail. A skin-likeness gate keeps them off hair and glasses. Matte tames shine; dewy adds glow. |
| Contour, bronzer | Shade toward the product. |
| Blush | Tint and multiply. Texture (powder, cream, liquid) and spread change the mask falloff. |
| Highlighter | Adds light where light already falls, with shimmer. |
| Eyeshadow | Lid or crease. Zones (inner, centre, outer) are weighted along each eye's axis. Shimmer and metallic add sparkle. |
| Eyeliner | Tapered lash-line geometry: thin, thick, winged, cat or smokey (with a haze). |
| Mascara | Individual curved lash strokes that shorten as the eye closes. |
| Brows | Pencil, gel or powder fill, with thickness and definition. Never lighter than the hair. |
| Lips | Recolour relative to the lip's own luminance. Matte clips highlights. Gloss adds a wet specular; metallic tints its highlights. A teeth guard applies on top of the mouth hole. |

## Product mapping

`ProductMapper.toMakeupProducts(product)` turns each store variant into a `MakeupProduct` (the schema in
`types.ts`). Rendering is driven only by that data, never by product names or ids.

- **Category.** `tryon:<category>` or keywords in the name or type (for example, "gloss" or "sculpt").
- **Finish.** `finish:<finish>`, else the product's `finish`.
- **Variant.** The exact variant id, so Add to bag always buys the tried shade.
- **Admin override.** An admin can map a new product with tags alone, such as `tryon:bronzer` or `finish:metallic`. `tryon:none` hides a product from the try-on.

The app mirrors the category rule in `mobile/src/lib/site.ts`.

## Improving an effect

Each category has a small encoder in `renderers.ts` and a branch in `shaders.ts`. Change those two to improve
one effect without touching the rest. Mask geometry for a region lives in one `MaskGenerator` method.

## Deployment notes

- **Model file.** `public/models/face_landmarker.task` must be the complete official file: 3,758,596 bytes,
  md5 `sOcnSQehZEQE/vZrKN1thQ==` from `storage.googleapis.com/mediapipe-models/.../float16/1/`. A truncated
  download fails with "Unable to open zip archive".
- **Live camera.** It needs a secure origin (HTTPS or localhost). In the app, the site and the API share one
  origin: `next.config.ts` forwards `/api/v1` and `/media` to the API.
- **ngrok user agent.** The app's WebView sends a non-browser user agent, so ngrok's free-tier warning page is skipped.
