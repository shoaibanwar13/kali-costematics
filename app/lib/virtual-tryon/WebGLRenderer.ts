/**
 * The GPU half of the engine: owns the WebGL 2 context, the frame / mask / low-pass textures and the three
 * programs (blur, composite). Per frame:
 *   1. upload the camera frame (or photo) as a texture
 *   2. upload the region masks and feather each with a two-pass Gaussian sized to the face
 *   3. build a blurred copy of the frame (the "low" skin tone the complexion layers replace)
 *   4. composite every makeup layer in one fragment pass straight to the visible canvas
 */
import { BLUR, COMPOSITE, MAX_LAYERS, VERTEX } from "./shaders";
import { ShaderManager, type Program } from "./ShaderManager";

type Target = { texture: WebGLTexture; framebuffer: WebGLFramebuffer; width: number; height: number };

export type CompositeUniforms = {
  hasFace: boolean;
  mirror: boolean;
  split: number;
  skin: [number, number, number];
  lipLum: number;
  eyeR: [number, number, number, number];
  eyeL: [number, number, number, number];
  count: number;
  type: Int32Array;
  finish: Int32Array;
  color: Float32Array;
  amount: Float32Array;
  param: Float32Array;
};

export class WebGLUnavailableError extends Error {}

export class WebGLRenderer {
  readonly gl: WebGL2RenderingContext;
  private shaders: ShaderManager;
  private blur: Program;
  private composite: Program;
  private quad: WebGLBuffer;
  private vao: WebGLVertexArrayObject;
  private frame: WebGLTexture;
  private rawMasks: WebGLTexture[] = [];
  private masks: Target[] = [];
  private maskTemp: Target | null = null;
  private low: Target | null = null;
  private lowTemp: Target | null = null;
  private frameSize = { width: 0, height: 0 };
  private maskSize = { width: 0, height: 0 };

  constructor(
    readonly canvas: HTMLCanvasElement,
    private maskCount: number,
  ) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: "high-performance" });
    if (!gl || gl.isContextLost()) throw new WebGLUnavailableError("webgl2-unavailable");
    this.gl = gl;
    this.shaders = new ShaderManager(gl);
    this.blur = this.shaders.create(VERTEX, BLUR);
    this.composite = this.shaders.create(VERTEX, COMPOSITE);

    const vao = gl.createVertexArray();
    const quad = gl.createBuffer();
    if (!vao || !quad) throw new WebGLUnavailableError("webgl-buffer");
    this.vao = vao;
    this.quad = quad;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    // One oversized triangle covers the viewport without a diagonal seam.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.frame = this.texture();
    for (let i = 0; i < maskCount; i += 1) this.rawMasks.push(this.texture());
  }

  private texture(): WebGLTexture {
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) throw new WebGLUnavailableError("webgl-texture");
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private target(width: number, height: number, previous: Target | null): Target {
    const gl = this.gl;
    if (previous && previous.width === width && previous.height === height) return previous;
    if (previous) {
      gl.deleteTexture(previous.texture);
      gl.deleteFramebuffer(previous.framebuffer);
    }
    const texture = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const framebuffer = gl.createFramebuffer();
    if (!framebuffer) throw new WebGLUnavailableError("webgl-framebuffer");
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { texture, framebuffer, width, height };
  }

  /** Sizes the output canvas to the frame and the working targets to the mask / low-pass resolutions. */
  resize(frameWidth: number, frameHeight: number, maskWidth: number, maskHeight: number) {
    if (this.canvas.width !== frameWidth || this.canvas.height !== frameHeight) {
      this.canvas.width = frameWidth;
      this.canvas.height = frameHeight;
    }
    if (this.frameSize.width !== frameWidth || this.frameSize.height !== frameHeight) {
      this.frameSize = { width: frameWidth, height: frameHeight };
      const lowWidth = Math.max(8, Math.round(frameWidth / 4));
      const lowHeight = Math.max(8, Math.round(frameHeight / 4));
      this.low = this.target(lowWidth, lowHeight, this.low);
      this.lowTemp = this.target(lowWidth, lowHeight, this.lowTemp);
    }
    if (this.maskSize.width !== maskWidth || this.maskSize.height !== maskHeight) {
      this.maskSize = { width: maskWidth, height: maskHeight };
      this.maskTemp = this.target(maskWidth, maskHeight, this.maskTemp);
      this.masks = Array.from({ length: this.maskCount }, (_, i) => this.target(maskWidth, maskHeight, this.masks[i] ?? null));
    }
  }

  uploadFrame(source: TexImageSource) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.frame);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  private draw(program: Program, target: Target | null, width: number, height: number) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(program.program);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private blurInto(source: WebGLTexture, temp: Target, out: Target, sigmaPx: number) {
    const gl = this.gl;
    const p = this.blur;
    gl.useProgram(p.program);
    gl.uniform1i(p.uniform("uInput"), 0);
    gl.uniform1f(p.uniform("uSigma"), sigmaPx);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source);
    gl.uniform2f(p.uniform("uStep"), 1 / temp.width, 0);
    this.draw(p, temp, temp.width, temp.height);
    gl.bindTexture(gl.TEXTURE_2D, temp.texture);
    gl.uniform2f(p.uniform("uStep"), 0, 1 / out.height);
    this.draw(p, out, out.width, out.height);
  }

  /** Uploads each mask canvas and feathers it by its own sigma (in mask pixels). */
  uploadMasks(canvases: HTMLCanvasElement[], sigmasPx: number[]) {
    const gl = this.gl;
    if (!this.maskTemp) return;
    canvases.forEach((canvas, i) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.rawMasks[i]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      this.blurInto(this.rawMasks[i], this.maskTemp!, this.masks[i], sigmasPx[i] ?? 0);
    });
  }

  /** The skin's low-frequency tone: the frame downsampled 4x and blurred by `sigmaPx` (low-res pixels). */
  buildLowPass(sigmaPx: number) {
    if (!this.low || !this.lowTemp) return;
    this.blurInto(this.frame, this.lowTemp, this.low, Math.max(0.5, sigmaPx));
  }

  render(u: CompositeUniforms) {
    const gl = this.gl;
    const p = this.composite;
    gl.useProgram(p.program);
    const bind = (unit: number, name: string, texture: WebGLTexture | undefined) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture ?? null);
      gl.uniform1i(p.uniform(name), unit);
    };
    bind(0, "uFrame", this.frame);
    bind(1, "uLow", this.low?.texture);
    this.masks.forEach((mask, i) => bind(2 + i, `uM${i}`, mask.texture));
    gl.uniform1i(p.uniform("uHasFace"), u.hasFace ? 1 : 0);
    gl.uniform1i(p.uniform("uMirror"), u.mirror ? 1 : 0);
    gl.uniform1f(p.uniform("uSplit"), u.split);
    gl.uniform3f(p.uniform("uSkin"), ...u.skin);
    gl.uniform1f(p.uniform("uLipLum"), u.lipLum);
    gl.uniform4f(p.uniform("uEyeR"), ...u.eyeR);
    gl.uniform4f(p.uniform("uEyeL"), ...u.eyeL);
    gl.uniform2f(p.uniform("uResolution"), this.canvas.width, this.canvas.height);
    gl.uniform1i(p.uniform("uCount"), Math.min(u.count, MAX_LAYERS));
    gl.uniform1iv(p.uniform("uType"), u.type);
    gl.uniform1iv(p.uniform("uFinish"), u.finish);
    gl.uniform3fv(p.uniform("uColor"), u.color);
    gl.uniform1fv(p.uniform("uAmount"), u.amount);
    gl.uniform4fv(p.uniform("uParam"), u.param);
    this.draw(p, null, this.canvas.width, this.canvas.height);
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  dispose() {
    const gl = this.gl;
    for (const target of [...this.masks, this.maskTemp, this.low, this.lowTemp]) {
      if (!target) continue;
      gl.deleteTexture(target.texture);
      gl.deleteFramebuffer(target.framebuffer);
    }
    for (const texture of [this.frame, ...this.rawMasks]) gl.deleteTexture(texture);
    gl.deleteBuffer(this.quad);
    gl.deleteVertexArray(this.vao);
    this.shaders.dispose();
    // No WEBGL_lose_context here: the canvas can be handed to a new session (React re-mounts, reopening the
    // studio), and a context lost on purpose never comes back on that canvas. The browser frees it with the canvas.
  }
}
