# Forma

**Open-source generator of custom anatomical cranial orthoses from 3D head scans.**

Forma is an experimental browser-based tool for creating custom helmet geometry from 3D models of the head.

The project explores a parametric approach to orthosis design: instead of manually sculpting a finished model, the user adjusts geometric parameters and generates a corresponding 3D shape.

## Live demo

[**Open Forma — H3 demo**](https://alexarayax.github.io/forma/)

The demo runs directly in the browser. No installation or build step is required.

## Features

- Import 3D head scans in STL format.
- Generate helmet geometry using parametric curves and arcs.
- Adjust shape, scale, and retention geometry.
- Apply asymmetric and diagonal compensation.
- Generate inner and outer surfaces, hollow rims, and structural elements.
- Configure fastening elements, including a ring and spring mechanism.
- Add ventilation perforations.
- Inspect the generated geometry and export the result as STL.
- Save and restore project parameters using JSON.

## Technology

- JavaScript — browser-native ES modules.
- [Three.js](https://threejs.org/) — 3D rendering and geometry.
- [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) — accelerated spatial queries.

Dependencies are included in the repository. No npm or bundler is required.

## Project status

Forma is an experimental engineering prototype. H3 is a working implementation available as a live demo.

The project focuses on geometric generation and interactive design. Clinical effectiveness, fit, and safety have not been independently validated. Generated models require appropriate professional assessment before any real-world use.

## License

The project license has not yet been selected. Third-party library licenses are retained alongside their respective dependencies.
