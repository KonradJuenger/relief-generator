# Relief editor

The editor turns a depth map into a solid binary STL for a clay stamp. It opens with a cylinder and sphere on the same plane, a 2 mm relief and a 3 mm backing. The example includes both a depth map and a clown pass. Advanced settings also accept a tangent-space normal map.

![Cylinder and sphere in the editor](docs/workspace.png)

## Download

On iPad or desktop, [open the editor in your browser](https://konradjuenger.github.io/relief-generator/). Images and STL generation stay on your device. In iPad Safari, choose **Share → Add to Home Screen** for quick access.

Get the Windows x64 installer or the macOS disk image for Apple Silicon (arm64) or Intel (x64) from [GitHub Releases](https://github.com/KonradJuenger/relief-generator/releases/latest). These builds have no publisher certificate or Apple notarization. Development builds are available as artifacts in [GitHub Actions](https://github.com/KonradJuenger/relief-generator/actions/workflows/desktop.yml).

## Schnellstart auf Deutsch

Die Oberfläche startet auf Deutsch. Oben kannst du zu Englisch wechseln. Die Prompts für Gemini bleiben in beiden Sprachen auf Englisch.

1. Tippe auf **Wie Foto** für die ganze Szene, **Pro Objekt** für runde Einzelformen oder **Freigestellt** für ein Motiv mit vereinfachten Konturen. Jede Taste kopiert ihren englischen Prompt direkt. Sende den Prompt mit dem Foto an Gemini. Lade das Graustufenbild über **Tiefenkarte laden**.
2. Wähle **Maskenprompt kopieren**. Schicke Gemini das Originalfoto und die fertige Tiefenkarte mit diesem Prompt. Lade die Farbmaske als **Objektmaske (Clownpass)**. Du kannst jedes Bildformat verwenden, das dein Browser oder die Desktop-App lesen kann. Prüfe, ob die Konturen unter **Tiefe** und **Maske** übereinstimmen.
3. Stelle **Wölbung aus Maske** bei runden Gegenständen zuerst auf 80–100 %. Für Gesichter oder feine Details hilft ein niedriger Wert. Bei **Tiefenstaffelung** liegen mit 0 % alle Objekte auf derselben Ebene. Erhöhe den Wert, um hellere Objekte anzuheben.
4. Lege die Maße und die **Reliefhöhe** fest. Wähle unter **Abdruck im Ton**, ob das Motiv im Ton vertieft oder erhaben erscheinen soll. Prüfe das Modell und wähle **STL exportieren**.

Unter **Beispiele → Zylinder und Kugel** kannst du 6 mm mit 2 mm vergleichen. Die beiden Objekte haben unterschiedliche Grauwerte in der Eingabekarte. Die Maske trennt sie, sodass beide denselben Höhenbereich nutzen.

![Gemessene Querschnitte der STL-Dateien bei 6 und 2 mm Reliefhöhe](docs/profiles.png)

### Gemini · Wie Foto

```text
Use my attached photograph as the exact reference for a single opaque greyscale depth PNG of the entire scene, including the background. Match its canvas, crop, perspective, pose, expression, asymmetry and visible contours pixel for pixel. Preserve the actual spacing and order of all visible surfaces with one linear depth scale, nearer lighter and farther darker. Retain the depth change along tilted objects, natural curvature across their width and sharp occlusion boundaries. Each pixel represents the first visible surface. Do not invent hidden geometry, paint edge outlines, force every rim to black or normalize objects separately.

I may later use a registered object-ID mask to remap the depth locally. Keep all silhouettes and intersections in place. Leave flattening, depth spacing, mirroring and the backing plate to the editor. Ignore lighting, pigment, textures, shadows and highlights. Return only the depth PNG, without the mask, a relief rendering, labels or borders.
```

### Gemini · Pro Objekt

```text
Use my attached photo to produce ONE opaque greyscale depth PNG of the main subject with every overlapping part. Keep the original framing, crop, aspect ratio, perspective, identity, pose, silhouettes and left-right orientation. Set the unrelated background to pure black.

Model the visible surface of EACH object separately. Use the available grey range inside each object for its volume, from a very dark outer rim up to a bright crest. Comparable objects should have comparable depth ranges. Keep subtle differences in overall brightness where they help identify depth order. A separate object-ID mask will let my editor remap the grey range of each visible object, fit curved profiles and set the depth spacing. Leave those operations to the editor.

For a sphere or the transverse section of a cylindrical form, vary height as a semicircle. The edge rises steeply, then the slope continuously decreases to horizontal at the center. Halfway from the center to the rim, height is about 87% of the peak. At 90% of the radius it is about 44%. Preserve the centerline of each tube, the direction of its tilt and all true overlaps. Stop the hidden surface where it is occluded. Do not draw black outlines between objects or create flat tops, raised shelves or bevels. Ignore lighting, shadows, color, reflections and texture. Return only the depth map, without a mask, relief rendering, labels or shading.
```

### Gemini · Freigestellt

```text
Create one opaque greyscale depth PNG of the main subject in my attached photo. Isolate that exact subject and its visible parts on pure black, retaining the original position, canvas, perspective, proportions, pose, asymmetries and expression. Keep a person recognizable. Refine ragged contours and simplify tiny surface texture, while preserving distinctive features, folds and the shape of the silhouette.

Model broad, continuous volumes. Keep meaningful detail inside each visible part using smooth depth gradients, light for raised areas and dark for recesses. Keep a face continuous across the forehead, cheeks, eyelids and nose. Preserve the true visible boundaries between separate objects. I will provide the editor with a matching color mask and control each object's height and curvature there. Do not inflate each feature into a separate bump, add separation grooves, dark outlines, steps, bevels or a backing plate. Do not recenter, mirror, beautify or invent hidden parts. Exclude lighting, shadows, color and reflections. Return only the greyscale map without the mask, text or a rendered preview.
```

### Gemini · Objektmaske

```text
Image 1 is my original photo. Image 2 is my accepted depth map. Return one opaque RGB object-ID PNG with the exact canvas, crop, orientation and pixel alignment of Image 2. Use solid pure black (#000000) for the background. Separate individual objects even when they are the same kind or at the same depth. Touching objects must have different colors. Reuse colors only for objects that do not touch. Choose from #FF0000, #00FF00, #0000FF, #FFFF00, #FF00FF, #00FFFF or #FFFFFF. Give each overlapping tube its own color and keep the container separate. Keep a face and its features together. Give an overlapping foreground hand a separate color when it forms a distinct depth layer. Keep each occlusion boundary where it is. Use flat fills with hard edges, no gradients, text, shadows, transparency or outlines. Return only the map.
```

## Make a relief

Select **EN** for English controls. All prompts are in English. The three buttons copy a prompt in one tap. Use **As shot** for the full scene and original depth relationships, **Per object** for rounded forms with a separate clown pass, or **Isolated** for a refined subject on black. Send the copied prompt and your photograph to Gemini. Load the resulting greyscale PNG in the editor. The buttons leave the current mesh unchanged.

**Relief height** scales camera-axis depth. With a linear depth map alone, every positive surface height above the backing equals the grey value from 0 to 1 multiplied by the chosen height. Reducing the height scales both local curvature and gaps. The stamp fills the space down to the backing. It cannot represent undercuts or hidden surfaces.

Try **Examples → Crossed cylinders** at 20 mm and 2 mm. The [16-bit depth PNG](src/assets/cylinders.png) comes from orthographic ray intersections with four tilted cylinders. Regenerate it with `node scripts/cylinders.mjs`.

1. Click or drop an image into **Depth map** or **Normal map**. The first import replaces the example. PNG, JPEG and WebP are supported. Greyscale 16-bit PNG preserves depth precision.
2. Set the footprint in millimetres. The first image supplies the aspect ratio. Unlock the chain to change width and height independently. **Match image ratio** restores the proportions of the depth image, or the normal image when used alone, keeps the current longest side and links the dimensions again. Set the height range of each loaded map in millimetres. **Base thickness** adds solid material beneath the lowest possible point.
3. Choose **Recessed** for a positive tool or **Raised** for a negative tool. With both maps loaded, adjust **Normal blend** while inspecting the 3D model.
4. The mesh defaults to 1024 samples along the longest edge. The resolution selector above Export supports up to 2048. A 2048 × 2048 binary STL is about 420 MB. The shorter edge follows the physical aspect ratio. Check the export bounds, triangle count and file size below the preview. The interactive view uses a lighter mesh at high resolutions.
5. Select **Export STL**. The model includes side walls and a flat underside. STL stores coordinates without unit metadata, so select millimetres in your slicer or CAD importer.

Drag the model to orbit, right-drag to pan and scroll to zoom. The camera menu offers isometric, top and front views. The corner brackets fit the model to the viewport.

### Choose the impression you want

| Desired result in clay | Stamp settings |
| --- | --- |
| A recessed portrait or figure | **Recessed** (positive tool) makes the subject stand proud of the tool and press into the clay. |
| A raised portrait or figure | **Raised** (negative tool) cuts the subject into the tool and lets the surrounding face press the clay down. |
| A face or lettering in the source orientation | Keep **Mirror for stamping** on. The tool reverses left to right and the transfer reverses it again. |

The 3D preview shows the printable tool. The Depth and Normal tabs show the original images. Press a small test in your own clay to judge the relief depth and how well the finest features release.

## Shaping objects independently

Use **Copy mask prompt** with the original photo and accepted depth map. The object mask (clown pass) can be any image format your browser or desktop app can decode, including JPEG, WebP and PNG. Lossless formats preserve color boundaries best. Use black for the background and one of seven solid palette colors per object. Touching objects need different colors. Disconnected regions of the same color are processed independently.

- **Curvature from mask** blends the locally rescaled greys with an elliptical profile. At 0% each region spans its own 1st to 99th percentile range. At 100% its outline controls the shape. A region with almost no grey variation uses the mask profile as a fallback. Very thin fragments with no interior are ignored.
- For a round section at normalized distance `r` from its center, height is proportional to `sqrt(1 - r²)`. This yields a steep rim and a horizontal crest. The editor fits near-elliptical masks and uses the short axis for horizontal and vertical rectangular tubes. For irregular outlines it estimates the section using distance from the visible edge. Occlusion can make objects appear narrower or create grooves.
- **Depth spacing** starts at 0% on one common plane. Higher values reserve part of the available relief for lifting brighter regions according to the midpoint of their original grey range. Differences below 15% of the full grey scale produce proportionally smaller shifts. The mask itself gives no front-to-back ordering.

Try **Examples → Cylinder and sphere** with [depth](src/assets/profiles-depth.png) and [mask](src/assets/profiles-mask.png). Regenerate both with `node scripts/profiles.mjs`. Remove the mask for direct depth scaling.

### Optional normals

Depth map height scales black through white into millimetres. The editor smooths the normal vectors, integrates their slopes independently, and scales their reconstructed heights to Normal height. Normal blend interpolates point by point. With 5 mm and 4 mm maps at 50%, coincident peaks reach 4.5 mm above the base. Peaks in different locations give a lower combined maximum. A single map always uses its own height setting. Base thickness and normal format are under Advanced settings.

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

Start with depth alone and inspect the model from the top. Increase normal influence while checking landmarks such as eyelids, the nose tip and the lip line for doubled edges. Use **Match image ratio** to restore the photograph’s proportions after resizing.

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
