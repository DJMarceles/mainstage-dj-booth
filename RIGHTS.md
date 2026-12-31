# Credits and rights

## Application

This is a technical portfolio project. No project-wide software license is included. Ask the project owner before reusing or distributing the original application code, documentation or screenshots beyond applicable permissions.

## Audio and artwork

This edition contains no recorded tracks. It generates six demos using [the synthesizer](src/dsp/synth.js). The icons and LED image show a level profile derived from the first bar of the synthesized track *Sunset Boulevard*. The screenshots show this edition.

The linked live app is a separate installation and includes recordings and artist graphics. No additional permission to use those materials or any referenced names or marks is granted here.

The hardware references describe the controls being simulated. This is an independent project. No endorsement by equipment manufacturers is implied.

## Three.js

The [vendor directory](vendor/) contains Three.js r170, OrbitControls and post-processing modules from [Three.js 0.170.0](https://github.com/mrdoob/three.js/tree/r170). The [original MIT notice](vendor/THREE-LICENSE) applies to that software. Three modules use local shader paths to match this directory layout.

- [EffectComposer](vendor/pp/EffectComposer.js)
- [OutputPass](vendor/pp/OutputPass.js)
- [UnrealBloomPass](vendor/pp/UnrealBloomPass.js)

Geometry, rigged figures and stage effects are created in [the scene modules](src/scene/). Text uses fonts available on the device. No separate font or 3D model files are bundled. The optional container uses the Caddy base image. The image and browser test tools are not part of this source distribution.
