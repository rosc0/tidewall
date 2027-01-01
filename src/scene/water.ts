import { Color, DataTexture, FloatType, Mesh, NearestFilter, PlaneGeometry, RedFormat, ShaderMaterial, Vector2 } from 'three';
import { HALF } from './layout.ts';
import { palette } from './palette.ts';

const vertex = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPos = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;

// Foam hugs every tile that is still dry; flooded tiles show through paler, shallow water.
const fragment = /* glsl */ `
  uniform sampler2D uTops;
  uniform vec2 uSize;
  uniform float uSea, uTime;
  uniform vec3 uDeep, uMid, uShallow, uFoam;
  varying vec2 vPos;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    vec2 board = vPos + uSize * 0.5;
    vec2 cell = floor(board);
    float shore = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = cell + vec2(x, y);
      if (c.x < 0.0 || c.y < 0.0 || c.x >= uSize.x || c.y >= uSize.y) continue;
      if (texelFetch(uTops, ivec2(c), 0).r < uSea) continue;
      vec2 d = abs(board - c - 0.5) - ${HALF.toFixed(2)};
      shore = min(shore, length(max(d, 0.0)));
    }
    bool inside = cell.x >= 0.0 && cell.y >= 0.0 && cell.x < uSize.x && cell.y < uSize.y;
    float under = inside ? uSea - texelFetch(uTops, ivec2(cell), 0).r : 9.0;

    float away = length(max(abs(vPos) - uSize * 0.5, 0.0));
    float swell = noise(vPos * 0.9 + vec2(uTime * 0.12, uTime * 0.2)) + 0.5 * noise(vPos * 2.3 - uTime * 0.17);
    vec3 color = mix(uMid, uDeep, smoothstep(0.0, 6.0, away + swell * 1.4 - 0.7));
    color = mix(color, uShallow, (1.0 - smoothstep(0.0, 0.7, under)) * 0.75);
    float alpha = inside && under > 0.0 && under < 1.5 ? mix(0.62, 0.86, smoothstep(0.1, 0.8, under)) : 0.94;

    float glint = smoothstep(0.74, 0.78, noise(vec2(vPos.x * 2.2 + uTime * 0.1, vPos.y * 7.0 - uTime * 0.28)) * noise(vPos * 0.7 + uTime * 0.06) * 1.35);
    color = mix(color, uShallow, glint * 0.3);

    float ragged = noise(vPos * 7.0 + uTime * 0.35) * 0.06;
    float lap = 0.045 + 0.025 * sin(uTime * 1.1 + vPos.x + vPos.y * 1.3);
    float foam = 1.0 - smoothstep(lap + ragged, lap + ragged + 0.025, shore);
    float ring = smoothstep(0.03, 0.0, abs(shore - 0.2 - lap - ragged)) * 0.45 * step(0.001, away);
    foam = max(foam, ring);
    color = mix(color, uFoam, foam * 0.9);
    alpha = max(alpha, foam * 0.95);

    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }`;

/** The sea. Set `level` to raise it; call setTops when the ground changes. */
export class Water {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private tops: DataTexture;

  constructor(cols: number, rows: number) {
    this.tops = new DataTexture(new Float32Array(cols * rows), cols, rows, RedFormat, FloatType);
    this.tops.minFilter = this.tops.magFilter = NearestFilter;
    const material = new ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      uniforms: {
        uTops: { value: this.tops }, uSize: { value: new Vector2(cols, rows) }, uSea: { value: 0 }, uTime: { value: 0 },
        uDeep: { value: new Color(palette.deep) }, uMid: { value: new Color(palette.sea) },
        uShallow: { value: new Color(palette.shallow) }, uFoam: { value: new Color(palette.foam) },
      },
    });
    this.mesh = new Mesh(new PlaneGeometry(90, 90).rotateX(-Math.PI / 2), material);
    this.mesh.renderOrder = 1;
  }

  get level() { return this.mesh.position.y; }
  set level(y: number) {
    this.mesh.position.y = y;
    this.mesh.material.uniforms.uSea.value = y;
  }
  set time(t: number) { this.mesh.material.uniforms.uTime.value = t; }

  setTop(index: number, y: number) {
    (this.tops.image.data as Float32Array)[index] = y;
    this.tops.needsUpdate = true;
  }

  dispose() {
    this.tops.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
