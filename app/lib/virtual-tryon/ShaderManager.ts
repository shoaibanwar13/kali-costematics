/** Compiles and links GLSL programs and caches their uniform locations. */
export type Program = {
  program: WebGLProgram;
  uniform: (name: string) => WebGLUniformLocation | null;
};

export class ShaderManager {
  private programs: WebGLProgram[] = [];
  private shaders: WebGLShader[] = [];

  constructor(private gl: WebGL2RenderingContext) {}

  private compile(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("webgl-shader-create");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`webgl-shader-compile: ${log}`);
    }
    this.shaders.push(shader);
    return shader;
  }

  create(vertex: string, fragment: string): Program {
    const gl = this.gl;
    const program = gl.createProgram();
    if (!program) throw new Error("webgl-program-create");
    gl.attachShader(program, this.compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, this.compile(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, "aPosition");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`webgl-program-link: ${gl.getProgramInfoLog(program)}`);
    this.programs.push(program);
    const cache = new Map<string, WebGLUniformLocation | null>();
    return {
      program,
      uniform: (name) => {
        if (!cache.has(name)) cache.set(name, gl.getUniformLocation(program, name));
        return cache.get(name) ?? null;
      },
    };
  }

  dispose() {
    for (const program of this.programs) this.gl.deleteProgram(program);
    for (const shader of this.shaders) this.gl.deleteShader(shader);
    this.programs = [];
    this.shaders = [];
  }
}
