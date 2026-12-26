# Relief editor

The editor turns a depth map into a solid binary STL for a clay stamp. The bundled portrait starts at 40 × 40 mm with 5 mm of available relief and a 3 mm backing. Advanced mode accepts an object map and a tangent-space normal map.

![Portrait stamp in the editor](docs/workspace.png)

## Download

On iPad or desktop, [open the editor in your browser](https://konradjuenger.github.io/relief-generator/). Images and STL generation stay on your device. In iPad Safari, choose **Share → Add to Home Screen** for quick access.

Get the Windows x64 installer or the macOS disk image for Apple Silicon (arm64) or Intel (x64) from [GitHub Releases](https://github.com/KonradJuenger/relief-generator/releases/latest). These builds have no publisher certificate or Apple notarization. Development builds are available as artifacts in [GitHub Actions](https://github.com/KonradJuenger/relief-generator/actions/workflows/desktop.yml).

## Make a relief

Choose **Same as photo** to retain the photographed depth relationships, **Depth compressed** (the default) to ask Gemini to fit the objects into a shared shallow height band while keeping shape within each object, or **Isolated and refined** to retain the subject’s identity while cleaning edges and flattening the background. Click **Copy depth prompt**, open Gemini, attach the original photograph and paste the prompt. Download the depth PNG and load it into the editor. This selector changes the prompt. The imported depth PNG supplies the shape.

1. Click or drop an image into **Depth map** or **Normal map**. The first import replaces the example. PNG, JPEG and WebP are supported. Greyscale 16-bit PNG preserves depth precision.
2. Set the footprint in millimetres. The first image supplies the aspect ratio. Unlock the chain to change width and height independently. **Use image ratio** restores the proportions of the depth image, or the normal image when used alone, keeps the current longest side and links the dimensions again. Set the height range of each loaded map in millimetres. **Base thickness** adds solid material beneath the lowest possible point.
3. Choose **Positive** to raise light areas, or **Negative** to recess them. With both maps loaded, adjust **Normal blend** while inspecting the 3D model.
4. The mesh defaults to 1024 samples along the longest edge. The resolution selector above Export supports up to 2048. A 2048 × 2048 binary STL is about 420 MB. The shorter edge follows the physical aspect ratio. Check the export bounds, triangle count and file size below the preview. The interactive view uses a lighter mesh at high resolutions.
5. Select **Export STL**. The model includes side walls and a flat underside. STL stores coordinates without unit metadata, so select millimetres in your slicer or CAD importer.

Drag the model to orbit, right-drag to pan and scroll to zoom. The camera menu offers isometric, top and front views. The corner brackets fit the model to the viewport.

### Choose the impression you want

| Desired result in clay | Stamp settings |
| --- | --- |
| A recessed portrait or figure | **Positive** makes the subject stand proud of the tool and press into the clay. |
| A raised portrait or figure | **Negative** cuts the subject into the tool and lets the surrounding face press the clay down. |
| A face or lettering in the source orientation | Keep **Mirror for stamping** on. The tool reverses left to right and the transfer reverses it again. |

The 3D preview shows the printable tool. The Depth and Normal tabs show the original images. Press a small test in your own clay to judge the relief depth and how well the finest features release.

## Using both maps

In **Advanced mode**, use **Copy object map prompt** with the original photo and accepted depth PNG. The resulting object map (clown pass) uses black for the background and one of seven distinct flat palette colors per visible layer. Load it as PNG and adjust **Scene compression**. At 0% the depth map keeps its original heights. Higher values move each layer into a shallower shared range while preserving variation inside it. The relief height still sets the physical limit. An aligned normal map can add small local changes within the object regions.

Depth map height scales black through white into millimetres. The editor smooths the normal vectors, integrates their slopes independently, and scales their reconstructed heights to Normal height. Normal blend interpolates point by point. With 5 mm and 4 mm maps at 50%, coincident peaks reach 4.5 mm above the base. Peaks in different locations give a lower combined maximum. A single map always uses its own height setting. Base thickness and normal format are under Advanced mode.

## Nano Banana prompts for a clay stamp

Generate the depth image first. Replace the bracketed subject and aspect ratio below. If you have a reference portrait or drawing, attach it to the first prompt. Save the resulting image as a PNG. A depth map alone is sufficient for a finished stamp.

### 1. Generate the depth map

```text
Make one greyscale displacement map for a small bas-relief stamp to press into soft clay.
The subject is [a left-facing portrait bust with swept-back hair and a short draped collar].
Use a [1:1 square] canvas. Imagine the longest edge will measure 40 mm and the available
relief height is 2 mm. Keep the subject in its original left-right orientation.

View the stamp face straight on in orthographic projection. Keep the complete silhouette
inside the canvas with a clear black margin on every side. Follow the pose, proportions,
expression and distinguishing features of the attached reference if one is provided.
For a full figure, keep the gesture legible and group fingers, folds and accessories into
broad shapes that will still read at this scale.

Encode elevation directly as brightness. Pure black is the flat background at zero relief.
Dark grey is shallow, middle grey is halfway up and white is the highest point. Model a
portrait as continuous volumes: a gently raised forehead and cheek, a rounded nose bridge,
recessed eye sockets, broad eyelids and a simple mouth. Group hair into a few locks.
Give projecting details sloping sides and round their ends. Use smooth tonal transitions
to describe those slopes. Each pixel must represent exactly one surface height.

Keep the background uniform. Omit cast shadows, directional lighting, specular highlights,
skin colour, pores, ink outlines, wood grain, text, rulers, borders, a handle and a backing
plate. The editor will build the backing and apply any mirroring or inversion. Return one
opaque, achromatic height-map image filling the canvas, without a mockup or legend.
```

Inspect the silhouette, nose, eyelids and any small gaps in the 3D preview. A dark painted eyebrow becomes a physical groove. Regenerate the depth image if that groove would spoil the impression.

### 2. Generate an optional matching normal map

Attach the **exact saved depth PNG** to a second request. Keep the same aspect ratio and output dimensions. Paste this prompt.

```text
Use the attached greyscale height map as the precise geometry and registration reference.
Produce one OpenGL tangent-space (+Y) RGB normal map of that same shallow clay-stamp
surface. Preserve pixel positions, silhouette, camera, scale, margin and crop. Keep the
pose and every facial feature exactly where they are. Derive local slopes from the
height gradients. Add fine rounded detail only where the depth image already supports it.

Use the OpenGL convention: red encodes the outward normal along image-right, green
encodes the outward normal along image-up, and blue encodes the outward normal toward
the viewer. Encode -1 as 0, zero as approximately 128 and +1 as 255. Every level region,
including the whole flat background, should be approximately RGB (128, 128, 255).
On a mound, its right-facing flank has red above 128 and its top-facing flank has green
above 128. Keep the blue channel positive. Preserve the shallow relief and rounded slopes.

Return only the opaque RGB normal-map image. Omit lighting, albedo, shadows, text,
frames, a comparison panel and any mirror or polarity change.
```

Load the pair, select **OpenGL (+Y)** and start with **Normal blend** at zero. Increase it while inspecting the eyes and silhouette. If an edge appears twice or a feature drifts, lower the influence or use depth alone. **DirectX (−Y)** is available for maps made with the opposite green-channel convention.

## Nano Banana prompts for an existing photograph

Use this pair when the stamp should reproduce a particular photograph. Attach the original photo for the first prompt. Keep the output in the photograph’s original orientation and let the editor handle mirroring and physical depth. A single photograph supports an estimate of visible shape, especially where lighting or occlusion hides detail.

### 1. Estimate depth in the original camera view

```text
Use the attached photograph directly as the pixel registration reference. Return one
opaque greyscale depth PNG of the visible scene. Match its aspect ratio, framing and
pixel dimensions as closely as possible. Keep the original lens perspective, camera
angle, foreshortening, head tilt, gaze, expression, pose and every occluding edge.
If the photo cuts off a shoulder or a face at the edge, preserve that exact cutoff.
Keep left and right unchanged. Do not turn the subject into a cameo, sculpture,
illustration or profile view. Do not beautify, symmetrize or invent hidden anatomy.

Encode relative distance from the original camera: nearer visible surfaces are lighter,
farther surfaces darker. Reserve black for the far plane. Preserve foreground/background
ordering, and keep enough tonal range across the subject for the nose, cheeks, eyelids,
ears or overlapping limbs to retain their observed depth. Keep continuous surfaces smooth
and preserve depth breaks where one object hides another. Infer shape independently of
pigment and illumination: a dark eyebrow, white shirt, catchlight or cast shadow should
change height only when the underlying geometry does. Output only the map, without
the photo alongside it, annotations, a new frame or a backing plate.
```

For a subject-only stamp, append: “Keep the subject exactly where it is. Set all background pixels to pure black, preserving the original canvas and silhouette.”

### 2. Estimate matching surface normals

```text
Image 1 is the original photograph. Image 2 is the accepted greyscale depth PNG.
Return one opaque RGB OpenGL tangent-space (+Y) normal map on the exact canvas of
Image 2. Treat its depth boundaries and feature positions as fixed. Use Image 1 to
resolve local shape inside those boundaries while retaining the photographed camera
view, perspective, asymmetries and expression. Keep every visible contour registered.

Encode the local orientation of the height surface: red points image-right, green
image-up and blue out toward the viewer. Encode -1 as 0, zero as 128 and +1 as 255.
Use RGB (128,128,255) for flat areas. Follow the slopes in Image 2; retain fine folds
or facial planes only where the photograph supports real surface shape. Ignore
pigmentation, highlights, shadows and sensor noise. Do not add carved lines, relief
styling, invented detail, mirroring or a new viewpoint. Return only the normal map.
```

Start with depth alone and inspect the model from the top. Increase normal influence while checking landmarks such as eyelids, the nose tip and the lip line for doubled edges. Use **Use image ratio** to restore the photograph’s proportions after resizing.

## Run from source

Use Node.js 24 and npm.

```sh
npm ci
npm start
```

`npm run dev` opens a development server for the browser editor. `npm test` checks STL topology, dimensions, normal reconstruction, blending and polarity. `npm run package` builds an installer for the host system under `release/`.

GitHub Actions tests and packages all three desktop targets on pushes to main, pull requests and manual runs. Pushing a version tag such as `v0.1.0` also publishes the installers as a GitHub Release.

## License

[MIT](LICENSE). The example is an original generated portrait height map. Its matching normals are derived by [scripts/cameo-normals.mjs](scripts/cameo-normals.mjs).
