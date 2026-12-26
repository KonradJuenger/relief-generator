# Relief editor

The editor turns a depth map into a solid binary STL for a clay stamp. The bundled portrait starts at 40 × 40 mm with 5 mm of available relief and a 3 mm backing. Advanced settings accept an object map and a tangent-space normal map.

![Portrait stamp in the editor](docs/workspace.png)

## Download

On iPad or desktop, [open the editor in your browser](https://konradjuenger.github.io/relief-generator/). Images and STL generation stay on your device. In iPad Safari, choose **Share → Add to Home Screen** for quick access.

Get the Windows x64 installer or the macOS disk image for Apple Silicon (arm64) or Intel (x64) from [GitHub Releases](https://github.com/KonradJuenger/relief-generator/releases/latest). These builds have no publisher certificate or Apple notarization. Development builds are available as artifacts in [GitHub Actions](https://github.com/KonradJuenger/relief-generator/actions/workflows/desktop.yml).

## Schnellstart auf Deutsch

Oberfläche und Prompts sind standardmäßig auf Deutsch. Oben kannst du zu Englisch wechseln. Die Auswahl bleibt auf dem Gerät gespeichert, sofern der Browser dies erlaubt.

1. Wähle **Flaches Relief · Kameratiefe** und **Prompt kopieren**. Sende den Prompt zusammen mit dem Foto an Gemini. Lade das Graustufenbild über **Tiefenkarte laden**. Hast du bereits eine Karte, kannst du direkt damit anfangen.
2. Stelle die Maße ein. **Reliefhöhe** skaliert alle Tiefen über der Grundplatte gemeinsam. Unter **Beispiele → Gekreuzte Zylinder** kannst du 20 mm mit 2 mm vergleichen.
3. Wähle unter **Abdruck im Ton**, ob das Motiv im Ton vertieft oder erhaben erscheinen soll. Prüfe das Modell und wähle **STL exportieren**.

![Vier gekreuzte Zylinder, auf ein Zehntel der Tiefe gestaucht und als Stempel](docs/cylinders.png)

Eine Tiefenkarte reicht aus. Die Objektmaske und die Normalenkarte sind unter **Erweitert** optional. Eine Farbmaske allein enthält keine Information zur Wölbung. Ist eine Fläche in der Tiefenkarte einfarbig, bleibt sie beim Skalieren eben.

### Standardprompt für Nano Banana

```text
Erzeuge aus meinem Foto eine einzige deckende Tiefenkarte in Graustufen als PNG. Erfasse das Hauptmotiv mit allen einander überlagernden Teilen. Behalte Bildgröße, Ausschnitt, Perspektive, Identität, Pose, Umrisse und Seitenorientierung exakt bei. Setze den übrigen Hintergrund auf reines Schwarz.

Rekonstruiere gedanklich zuerst die räumliche Form. Erfasse an jedem Bildpunkt die erste von der Kamera aus sichtbare Oberfläche. Kodiere die Tiefe entlang der Kameraachse mit einer einzigen linearen Skala für das ganze Motiv. Der nächste Punkt ist weiß, der entfernteste sichtbare Teil des Motivs dunkelgrau. Nutze den vollen Tiefenumfang. Die Höhe reduziere ich später in der Software.

Erhalte den stetigen Tiefenverlauf entlang schräg liegender Körper. Quer zu einem runden Rohr folgt die Tiefe einem Kreisbogen. Vom Scheitel zu beiden Rändern nimmt die Neigung kontinuierlich zu. Erhalte die genaue Kante, an der ein näherer Körper einen anderen verdeckt. Vermeide flache Plateaus, einfarbige Höhenstufen, Konturlinien, weichgezeichnete Ränder und erfundene Fasen. Ignoriere Materialfarben, Reflexe, Licht, Texturen und Schatten. Gib ausschließlich die Tiefenkarte ohne Schattierung, Beschriftung oder Reliefansicht aus.
```

## Make a relief

Select **EN** for English controls and prompts. Choose **Shallow relief · camera depth** (the default) to capture the subject with its full depth on a black background, **Same as photo** for the entire scene, or **Isolated and refined** for simplified detail. Click **Copy prompt**, open Gemini, attach the original photograph and paste the prompt. Download the depth PNG and load it into the editor. The style selector only changes the prompt.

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

## Using both maps

In **Advanced settings**, use **Copy mask prompt** with the original photo and accepted depth PNG. The resulting object map (clown pass) uses black for the background and one of seven solid palette colors per object. Touching objects need different colors. Reuse colors only for separate objects that can share compression settings. Load it as PNG and adjust **Scene compression**. At 0% the depth map keeps its original heights. Higher values move each layer into a shallower shared range while preserving variation inside it. The relief height still sets the physical limit. An aligned normal map can add small local changes within the object regions.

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
