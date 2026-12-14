# Cellblock 4B — Three.js GPU Path-Traced Prison Cell

An interactive, physically-based **WebGL2 GPU path-traced** run-down prison cell built with **Three.js**, **`three-gpu-pathtracer`**, procedural architectural modeling, and **CC0 Poly Haven** photogrammetry scans, HDRI lighting, and 3D props — modeled after a Nano Banana concept reference.

![Path-Traced Prison Cell — Doorway View](docs/render-doorway.png)

## Reference vs. Path-Traced Close-Up

| Nano Banana Reference | Path-Traced Plumbing Corner (Sink, Toilet & Mirror) |
| :---: | :---: |
| ![Nano Banana Reference](docs/reference.jpg) | ![Path-Traced Sink and Toilet](docs/render-plumbing.png) |

## Highlights

- **Real-Time Progressive GPU Path Tracing (`three-gpu-pathtracer`)**: Physically accurate multi-bounce global illumination, soft contact shadows, crisp barred window sunlight shafts, real reflections in the tarnished steel mirror, and Multiple Importance Sampling (MIS) via an invisible daylight window portal `RectAreaLight` + directional sun + warm tungsten ceiling pendant.
- **Hybrid CC0 Poly Haven + Procedural PBR Surfaces**:
  - Peeling two-tone institutional mint-green & off-white painted cinderblock walls composited directly over Poly Haven's real scanned `concrete_wall_003`, complete with ceiling water seepage, corner mildew, baseboard grime, and scratched prison tally marks.
  - Cracked concrete floor (`concrete_floor_damaged_01`), rusted steel bunk/bars/desk (`rusty_metal_02`), coarse wool blanket & stained linen (`rough_linen`), grimy glazed porcelain toilet with exposed S-trap, brushed stainless steel prison sink with gooseneck faucet and exposed galvanized P-trap plumbing.
- **Interactive Studio Controls**:
  - 4 camera presets (`Cell Doorway`, `Sink & Toilet`, `Bunk & Window`, `Desk & Bars`) + full `OrbitControls`.
  - Live controls for **GPU Path Tracing vs. Fast Raster Preview**, optional **Volumetric Dust God Rays** (`FogVolumeMaterial`), max bounces, render scale, sun azimuth, sunlight intensity, overhead cage bulb glow, exposure, pause/resume, PNG snapshot download, and a built-in Nano Banana reference modal.

## Run Locally

```bash
npm install
npm run dev
```

Then open `http://127.0.0.1:5179` in any WebGL2-capable browser.

## CC0 Asset Attribution

All external scans, HDRI lighting, and prop meshes are licensed **CC0** from [Poly Haven](https://polyhaven.com/):
- **HDRI**: `autumn_field_puresky` (1K)
- **PBR Textures**: `concrete_wall_003`, `concrete_floor_damaged_01`, `rusty_metal_02`, `metal_plate`, `rough_linen`
- **3D Models**: `can_rusted`, `binder_notebook`, `caged_hanging_light`
