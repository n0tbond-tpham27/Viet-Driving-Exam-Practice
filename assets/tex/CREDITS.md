# Credits — textures and HDRIs

All assets are CC0 1.0 (public domain dedication) unless noted; no attribution is legally required, credited here anyway.

## PBR material sets (assets/tex/<name>/)

- asphalt: Poly Haven, "Clean Asphalt", CC0 1.0 - https://polyhaven.com/a/clean_asphalt (tile 2.1 m, 1024px)
- asphalt_worn: Poly Haven, "Asphalt 07", CC0 1.0 - https://polyhaven.com/a/asphalt_07 (tile 2.5 m, 1024px)
- concrete: Poly Haven, "Concrete Floor 03", CC0 1.0 - https://polyhaven.com/a/concrete_floor_03 (tile 2.5 m, 1024px)
- sidewalk: Poly Haven, "Concrete Pavers 02", CC0 1.0 - https://polyhaven.com/a/concrete_pavers_02 (tile 2.0 m, 1024px)
- curb: Poly Haven, "Grey Tiles", CC0 1.0 - https://polyhaven.com/a/grey_tiles (tile 2.2 m, 512px)
- grass: Poly Haven, "Leafy Grass", CC0 1.0 - https://polyhaven.com/a/leafy_grass (tile 2.0 m, 1024px)
- dirt: Poly Haven, "Dirt", CC0 1.0 - https://polyhaven.com/a/dirt (tile 2.0 m, 512px)
- metal: Poly Haven, "Box Profile Metal Sheet", CC0 1.0 - https://polyhaven.com/a/box_profile_metal_sheet (tile 2.0 m, 512px)
- brick: Poly Haven, "Brick Wall 09", CC0 1.0 - https://polyhaven.com/a/brick_wall_09 (tile 2.01 m, 512px)
- plaster: Poly Haven, "Plastered Wall 02", CC0 1.0 - https://polyhaven.com/a/plastered_wall_02 (tile 2.23 m, 512px)
- plaster_yellow: Poly Haven, "Concrete Wall 003", CC0 1.0 - https://polyhaven.com/a/concrete_wall_003 (tile 3.0 m, 512px)
- roof_tile: Poly Haven, "Clay Roof Tiles 02", CC0 1.0 - https://polyhaven.com/a/clay_roof_tiles_02 (tile 2.5 m, 512px)
- roof_metal: Poly Haven, "Corrugated Iron 02", CC0 1.0 - https://polyhaven.com/a/corrugated_iron_02 (tile 2.7 m, 512px)
- leather: Poly Haven, "Brown Leather", CC0 1.0 - https://polyhaven.com/a/brown_leather (tile 0.4 m, 512px)
- fabric: Poly Haven, "Denim Fabric 06", CC0 1.0 - https://polyhaven.com/a/denim_fabric_06 (tile 0.254 m, 512px)
- plastic_dark: ambientCG, "Plastic010", CC0 1.0 - https://ambientcg.com/view?id=Plastic010 (tile 0.5 m, 512px)
- tile_wall: Poly Haven, "Rectangular Facade Tiles", CC0 1.0 - https://polyhaven.com/a/rectangular_facade_tiles (tile 2.0 m, 512px)
- shutter: Poly Haven, "Painted Metal Shutter", CC0 1.0 - https://polyhaven.com/a/painted_metal_shutter (tile 2.0 m, 512px)
- wood_dark: Poly Haven, "Dark Wood", CC0 1.0 - https://polyhaven.com/a/dark_wood (tile 2.0 m, 512px)

## Generated (this project, no third-party source)
- puddle.webp, noise.webp, raindrops_normal.webp, water_normal.webp: procedural, generated with numpy (tileable FFT noise and droplet heightfields).

## HDRIs (assets/hdri/)

- day.hdr (2048x1024): Poly Haven, "Kloofendal 48d Partly Cloudy (Pure Sky)", CC0 1.0 - https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky
- overcast.hdr (1024x512): Poly Haven, "Kloofendal Overcast (Pure Sky)", CC0 1.0 - https://polyhaven.com/a/kloofendal_overcast_puresky
- dusk.hdr (1024x512): Poly Haven, "Belfast Sunset (Pure Sky)", CC0 1.0 - https://polyhaven.com/a/belfast_sunset_puresky
- night.hdr (1024x512): Poly Haven, "Modern Buildings Night", CC0 1.0 - https://polyhaven.com/a/modern_buildings_night

## Conventions
- color.webp sRGB; normal.webp OpenGL (+Y up); orm.webp R=AO, G=roughness, B=metalness (glTF-style packing).
- sunAzimuth = atan2(z,x) and sunElevation = asin(y) in three.js equirect convention: u = az/(2π)+0.5, v = el/π+0.5 (v=1 at top of file row 0). Sun direction = (cos el cos az, sin el, cos el sin az). Estimated from the brightest pixel: for night.hdr and dusk.hdr this is a lamp or horizon glow, not a real sun.
- tile = real metres, from Poly Haven dimensions (reported in mm). plastic_dark tile 0.5 m and generated tiles are estimates.
