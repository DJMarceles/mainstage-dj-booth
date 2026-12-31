// The last step of every picture on the website: tone mapping, and the colour grade on top of it.
// The grade sits inside the pass that has to run anyway, so it costs a few sums per pixel and no extra pass.
// VR and ?q=low draw without this pass and keep the plain tone mapping.
import { OutputPass } from '../vendor/pp/OutputPass.js';

const GRADE = `
  // in display light (0..1): cool shadows and warm lights, a little more contrast round the middle, richer colours, darker corners
  vec3 c = clamp(gl_FragColor.rgb, 0.0, 1.0); float y = dot(c, vec3(0.2126, 0.7152, 0.0722)), high = smoothstep(0.02, 0.45, y);
  c *= mix(vec3(0.95, 0.99, 1.12), vec3(1.035, 1.0, 0.95), high);
  c = mix(vec3(y), c, 1.10);
  c = max(c, 0.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.12) * 1.06;
  vec2 q = (vUv - vec2(0.5, 0.47)) * vec2(1.0, 0.9); c *= 1.0 - 0.6 * smoothstep(0.20, 0.66, dot(q, q));
  gl_FragColor.rgb = c;
`;
// Half a step of noise hides the bands that 256 steps leave in dark gradients. It stands still, so nothing flickers.
const DITHER = `
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
`;

export class GradePass extends OutputPass {
  constructor() {
    super();
    const source = this.material.fragmentShader, colour = source.indexOf('// color space'), end = source.lastIndexOf('}');
    if (colour < 0) throw new Error('vendor/pp/OutputShader.js changed: there is no place for the colour grade');
    this.material.fragmentShader = source.slice(0, colour) + GRADE + source.slice(colour, end) + DITHER + source.slice(end);
  }
}
