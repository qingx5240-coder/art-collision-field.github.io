import * as THREE from 'three';

// Colors sampled down the center of the reference, ordered from top to bottom.
const continuousPalette = [
  [0, 0xe7d5da],
  [0.26, 0xe8d6db],
  [0.46, 0xe8d7d9],
  [0.64, 0xe9dcd7],
  [0.81, 0xe9dfd3],
  [1, 0xeae3d0]
];

const skyPalette = [
  [0, 0xe1c9d3],
  [0.24, 0xe6cfd8],
  [0.52, 0xead7dc],
  [0.78, 0xf0e0dd],
  [1, 0xf1e1d8]
];

const groundWash = `
  float washHash(vec2 cell) {
    return fract(sin(dot(cell, vec2(41.7, 289.1))) * 43758.5453);
  }

  float washNoise(vec2 point) {
    vec2 cell = floor(point);
    vec2 fraction = fract(point);
    vec2 fade = fraction * fraction * (3.0 - 2.0 * fraction);
    return mix(
      mix(washHash(cell), washHash(cell + vec2(1.0, 0.0)), fade.x),
      mix(washHash(cell + vec2(0.0, 1.0)), washHash(cell + vec2(1.0, 1.0)), fade.x),
      fade.y
    );
  }
`;

function makeBackdrop(palette) {
  const rows = 256;
  const data = new Uint8Array(rows * 4);
  const stops = palette.map(([position, hex]) => [
    position, new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace)
  ]);
  let stop = 0;
  const color = new THREE.Color();
  for (let row = 0; row < rows; row++) {
    const y = row / (rows - 1);
    while (stop + 1 < stops.length - 1 && y > stops[stop + 1][0]) stop++;
    const [fromY, fromColor] = stops[stop];
    const [toY, toColor] = stops[stop + 1];
    color.copy(fromColor).lerp(toColor, (y - fromY) / (toY - fromY));
    // DataTexture rows begin at the bottom of the screen.
    data.set([
      Math.round(color.r * 255), Math.round(color.g * 255), Math.round(color.b * 255), 255
    ], (rows - 1 - row) * 4);
  }
  const texture = new THREE.DataTexture(data, 1, rows);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function enableEnvironmentDemo(scene, floorMaterial, stage) {
  const previewUrl = new URL(window.location.href);
  const variant = previewUrl.searchParams.get('environment');
  if (!['blush', 'blush-horizon', 'gray-pink-wash'].includes(variant)) return;
  const separateGround = variant === 'blush-horizon';
  const tintExisting = variant === 'gray-pink-wash';

  const originalBackground = scene.background;
  const originalFloorShader = floorMaterial.onBeforeCompile;
  const washTint = new THREE.Color(0xe5dadd);
  const backdrop = tintExisting
    ? originalBackground.clone().lerp(washTint, 0.25)
    : makeBackdrop(separateGround ? skyPalette : continuousPalette);
  const groundPaper = new THREE.Color(0xeee7d4);
  const groundPigment = new THREE.Color(0xe9dcbf);
  const groundDistance = new THREE.Color(0xe1d1c3);
  const groundColor = separateGround ? `
    vec2 ground = vFloorPosition.xz;
    float pigment = 0.75 * washNoise(ground * 0.095)
      + 0.25 * washNoise(ground * 0.27 + vec2(12.0, 6.0));
    vec3 paper = mix(demoGroundPaper, demoGroundPigment, smoothstep(0.20, 0.82, pigment));
    float distanceWash = smoothstep(12.0, 98.0, length(cameraPosition.xz - ground));
    vec3 paletteColor = mix(paper, demoGroundDistance, distanceWash * 0.75);
  ` : `
    float screenY = clamp(0.5 + 0.5 * vDemoFloorClip.y / vDemoFloorClip.w, 0.0, 1.0);
    vec3 paletteColor = texture2D(demoBackdrop, vec2(0.5, screenY)).rgb;
  `;

  scene.background = backdrop;
  floorMaterial.onBeforeCompile = function (shader, renderer) {
    originalFloorShader.call(this, shader, renderer);
    if (tintExisting) {
      // Recolor the already shaded floor so its luminance and shadow detail carry through.
      shader.uniforms.demoWashTint = { value: washTint };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 demoWashTint;')
        .replace('#include <fog_fragment>', `
          #include <fog_fragment>
          const vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);
          vec3 originalColor = gl_FragColor.rgb;
          vec3 tintColor = linearToOutputTexel(vec4(demoWashTint, 1.0)).rgb;
          vec3 tintChroma = tintColor - vec3(dot(tintColor, lumaWeights));
          vec3 washed = vec3(dot(originalColor, lumaWeights)) + tintChroma;
          gl_FragColor.rgb = clamp(mix(originalColor, washed, 0.28), 0.0, 1.0);
        `);
      return;
    }
    let fragmentDeclarations;
    if (separateGround) {
      shader.uniforms.demoGroundPaper = { value: groundPaper };
      shader.uniforms.demoGroundPigment = { value: groundPigment };
      shader.uniforms.demoGroundDistance = { value: groundDistance };
      fragmentDeclarations = `
        uniform vec3 demoGroundPaper;
        uniform vec3 demoGroundPigment;
        uniform vec3 demoGroundDistance;
        ${groundWash}
      `;
    } else {
      shader.uniforms.demoBackdrop = { value: backdrop };
      fragmentDeclarations = 'uniform sampler2D demoBackdrop;\nvarying vec4 vDemoFloorClip;';
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vDemoFloorClip;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvDemoFloorClip = gl_Position;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragmentDeclarations}`)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
      .replace('#include <fog_fragment>', `
        #include <fog_fragment>
        ${groundColor}
        float floorShade = mix(0.58, 1.0, getShadowMask()) * mix(0.994, 1.006, grain);
        gl_FragColor = linearToOutputTexel(vec4(paletteColor * floorShade, gl_FragColor.a));
      `);
  };
  floorMaterial.needsUpdate = true;

  const restore = document.createElement('button');
  restore.type = 'button';
  restore.className = 'environment-demo-restore';
  restore.textContent = 'Restore original colors';
  restore.addEventListener('click', () => {
    scene.background = originalBackground;
    floorMaterial.onBeforeCompile = originalFloorShader;
    floorMaterial.needsUpdate = true;
    if (backdrop.isTexture) backdrop.dispose();
    previewUrl.searchParams.delete('environment');
    window.history.replaceState(window.history.state, '', previewUrl);
    restore.remove();
    stage.querySelector('#scene').focus({ preventScroll: true });
  }, { once: true });
  stage.append(restore);
}
