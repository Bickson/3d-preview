<script>
  import { onMount, onDestroy } from 'svelte';
  import { init } from 'gcode-preview';
  import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
  import {
    AmbientLight,
    DirectionalLight,
    Group,
    Mesh,
    MeshStandardMaterial,
    Box3,
    Vector3
  } from 'three';

  import { isOversized } from '../lib'
    import ContactForm from '../lib/components/contactForm.svelte';
    import ContactNow from '../lib/components/contactNow.svelte';
  

  let canvas;
  let preview;
  let loader;
  let modelGroup;

  let statusMessage = 'Select an STL file to start';
  let errorMessage = '';
  let meshStats = null;
  let volumeMm3 = 0; // computed model volume in cubic millimeters
  let meshColor = '#38bdf8'; // mesh display color
  const palette = ['#000000', '#ffffff', '#1d4ed8', '#16a34a', '#dc2626', '#374151'];
  let isLoading = false; // show spinner while reading STL
  let oversize = false;
  let oversizeReason = '';
  let lastModelInfo = { name: '', width: 0, depth: 0, height: 0 };
  let lastFile = null;

  // customer facing margin
  let sellMargin = 1.7; // 70%

  // Material spill
  let materialSpill = 1.2; // 20%

  // Material data (density in g/cm^3, cost in SEK/kg)
  const materials = {
    PLA: { name: 'PLA', density: 1.24, costPerKg: 275 },
    PETG: { name: 'PETG', density: 1.27, costPerKg: 310 },
    ABS: { name: 'ABS', density: 1.04, costPerKg: 265 },
    NYLON_CF: { name: 'Fiber infused nylon', density: 1.15, costPerKg: 800 }
  };
  let selectedMaterialKey = 'PLA';
  let fillPercent = 40; // % of solid material (rough estimate)
  let quantity = 1; // number of prints

  // Currency selection (rates relative to SEK). Update as needed.
  const currencies = {
    SEK: { code: 'SEK', symbol: 'kr', rate: 1 },
    USD: { code: 'USD', symbol: '$', rate: 0.093 },
    EUR: { code: 'EUR', symbol: '€', rate: 0.085 }
  };
  let selectedCurrency = 'SEK';

  // Derived pricing values
  $: material = materials[selectedMaterialKey];
  $: volumeCm3 = volumeMm3 / 1000; // 1000 mm^3 = 1 cm^3
  $: solidFraction = Math.max(0, Math.min(1, fillPercent / 100));
  $: estimatedGrams = volumeCm3 * material.density * solidFraction;

  // Base price in SEK using material.costPerKg (SEK/kg)
  $: estimatedPriceSEK = (estimatedGrams / 1000) * material.costPerKg * materialSpill * sellMargin;
  $: currency = currencies[selectedCurrency];
  $: estimatedPrice = estimatedPriceSEK * currency.rate;
  $: costPerKgConverted = material.costPerKg * currency.rate;
  // Quantity handling
  $: qty = Math.max(1, +quantity || 1);
  $: estimatedGramsTotal = estimatedGrams * qty;
  $: estimatedPriceTotal = estimatedPrice * qty;

  const disposeMaterial = (material) => {
    if (Array.isArray(material)) {
      material.forEach((mat) => mat.dispose());
    } else if (material) {
      material.dispose();
    }
  };

  const disposeModel = () => {
    if (!modelGroup || !preview) return;
    modelGroup.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose?.();
        disposeMaterial(child.material);
      }
    });
    preview.scene.remove(modelGroup);
    modelGroup = undefined;
  };

  const centerModel = (mesh) => {
    // Center geometry so its local origin is at its bounding box center
    mesh.geometry.center();

    // Compute size in local space (before any group transforms)
    const box = new Box3().setFromObject(mesh);
    const size = new Vector3();
    const center = new Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Frame the object based on camera fov so it fits comfortably
    const fov = (preview.camera.fov * Math.PI) / 180;
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const distance = (maxDim / 2) / Math.tan(fov / 2) * 1.3; // 30% margin

    preview.camera.near = Math.max(0.1, distance / 100); // keep near small relative to distance
    preview.camera.far = Math.max(preview.camera.far, distance * 20);
    preview.camera.updateProjectionMatrix();

    // Place camera on a diagonal looking at origin
    const d = distance;
    preview.camera.position.set(d, d, d);
    preview.controls.target.set(0, 0, 0);
    preview.controls.update();

    return { size, center };
  };

  // Compute volume of a closed triangle mesh using signed tetrahedra volumes.
  // Assumes geometry units are millimeters (typical for STL).
  const computeVolumeMm3 = (geom) => {
    const geometry = geom.index ? geom.toNonIndexed() : geom;
    const pos = geometry.attributes.position;
    const array = pos.array;
    let volume = 0;
    for (let i = 0; i < array.length; i += 9) {
      const x1 = array[i], y1 = array[i + 1], z1 = array[i + 2];
      const x2 = array[i + 3], y2 = array[i + 4], z2 = array[i + 5];
      const x3 = array[i + 6], y3 = array[i + 7], z3 = array[i + 8];
      // Scalar triple product (v1 . (v2 x v3)) / 6
      const v321 = x3 * y2 * z1;
      const v231 = x2 * y3 * z1;
      const v312 = x3 * y1 * z2;
      const v132 = x1 * y3 * z2;
      const v213 = x2 * y1 * z3;
      const v123 = x1 * y2 * z3;
      volume += (-v321 + v231 + v312 - v132 - v213 + v123) / 6.0;
    }
    return Math.abs(volume);
  };

  const handleResize = () => {
    if (!preview || !canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const { clientWidth, clientHeight } = parent;
    preview.renderer.setPixelRatio(window.devicePixelRatio || 1);
    preview.renderer.setSize(clientWidth, clientHeight, false);
    preview.camera.aspect = clientWidth / clientHeight || 1;
    preview.camera.updateProjectionMatrix();
    // Render directly so gcode-preview doesn't wipe custom scene nodes
    preview.renderer.render(preview.scene, preview.camera);
  };

  const applyMeshColor = () => {
    if (!modelGroup) return;
    modelGroup.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m && m.color) {
          m.color.set(meshColor);
          m.needsUpdate = true;
        }
      }
    });
    preview?.renderer.render(preview.scene, preview.camera);
  };

  // React to both color change and model creation
  $: (meshColor, modelGroup, applyMeshColor());

  const loadStl = async (file) => {
    if (!file) return;
    errorMessage = '';
    meshStats = null;
    statusMessage = `Loading ${file.name}\u2026`;
    isLoading = true;
    oversize = false;
    oversizeReason = '';
    lastModelInfo = { name: '', width: 0, depth: 0, height: 0 };
    lastFile = file;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const geometry = loader.parse(arrayBuffer);
      geometry.computeVertexNormals();

      disposeModel();

      const material = new MeshStandardMaterial({
        color: meshColor,
        metalness: 0.1,
        roughness: 0.85
      });
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      modelGroup = new Group();
      // Keep STL in its native orientation and centered at world origin
      modelGroup.position.set(0, 0, 0);
      modelGroup.add(mesh);
      preview.scene.add(modelGroup);

      const { size } = centerModel(mesh);

      // Track model name and dimensions (mm)
      lastModelInfo = {
        name: file.name,
        width: +size.x.toFixed(2),
        depth: +size.y.toFixed(2),
        height: +size.z.toFixed(2)
      };

      // Check if oversized
      ({ oversize, oversizeReason } =  isOversized(size))
      
      // Compute volume (mm^3) from geometry
      try {
        volumeMm3 = computeVolumeMm3(geometry);
      } catch (e) {
        console.warn('Failed to compute volume', e);
        volumeMm3 = 0;
      }

      meshStats = {
        faces: geometry.index
          ? geometry.index.count / 3
          : geometry.attributes.position.count / 3,
        vertices: geometry.attributes.position.count,
        width: size.x.toFixed(2),
        depth: size.y.toFixed(2),
        height: size.z.toFixed(2),
        volumeMm3: Math.round(volumeMm3).toLocaleString(),
        volumeCm3: (volumeMm3 / 1000).toFixed(2)
      };

      statusMessage = `Showing ${file.name}`;
      // Rendering via gcode-preview.render() would reset the scene, so call renderer directly
      preview.renderer.render(preview.scene, preview.camera);
    } catch (error) {
      console.error('Failed to load STL', error);
      disposeModel();
      errorMessage = 'Could not read the STL file. Make sure it is valid and try again.';
      statusMessage = 'Select an STL file to start';
      preview?.renderer.render(preview.scene, preview.camera);
    } finally {
      isLoading = false;
    }
  };

  const onFileInput = (event) => {
    const [file] = event.currentTarget.files;
    loadStl(file);
  };

  const onDrop = (event) => {
    event.preventDefault();
    if (!event.dataTransfer) return;
    const [file] = Array.from(event.dataTransfer.files).filter((f) =>
      f.name.toLowerCase().endsWith('.stl')
    );
    if (file) {
      loadStl(file);
    } else {
      errorMessage = 'Drop an .stl file to preview it.';
    }
  };

  const onDragOver = (event) => {
    event.preventDefault();
  };

  onMount(() => {
    loader = new STLLoader();
    preview = init({
      canvas,
      backgroundColor: '#0f172a',
      renderExtrusion: false,
      renderTravel: false,
      disableGradient: true
    });

    preview.animate();

    const ambient = new AmbientLight(0xffffff, 0.6);
    const key = new DirectionalLight(0xffffff, 0.8);
    key.position.set(2, 1.5, 1);
    const fill = new DirectionalLight(0xffffff, 0.5);
    fill.position.set(-2, -1, -1);

    preview.scene.add(ambient);
    preview.scene.add(key);
    preview.scene.add(fill);

    window.addEventListener('resize', handleResize);
    handleResize();

    return () => {
      window.removeEventListener('resize', handleResize);
      disposeModel();
      preview?.dispose?.();
    };
  });

  onDestroy(() => {
    disposeModel();
    preview?.dispose?.();
  });

  

</script>

<main on:drop={onDrop} on:dragover={onDragOver}>
  <section class="sidebar">
    <h1>STL Preview</h1>
    <p>{statusMessage}</p>

    <label class="file-input">
      <span>Choose .stl file</span>
      <input type="file" accept=".stl" on:change={onFileInput} />
    </label>

    {#if errorMessage}
      <p class="error">{errorMessage}</p>
    {/if}

    {#if oversize}
      <ContactNow {lastModelInfo} {oversizeReason} />
    {:else if meshStats}
      <div class="stats">
        <h2>Model stats</h2>
        <ul>
          <!-- <li><strong>Vertices:</strong> {meshStats.vertices}</li>
          <li><strong>Faces:</strong> {meshStats.faces}</li> -->
          <li><strong>Width:</strong> {meshStats.width} mm</li>
          <li><strong>Depth:</strong> {meshStats.depth} mm</li>
          <li><strong>Height:</strong> {meshStats.height} mm</li>
          <li><strong>Volume:</strong> {meshStats.volumeCm3} cm³ ({meshStats.volumeMm3} mm³)</li>
        </ul>
      </div>

      <div class="stats">
        <h2>Price estimate</h2>
        <div class="row">
          <label for="material">Material</label>
          <select id="material" bind:value={selectedMaterialKey}>
            <option value="PLA">PLA</option>
            <option value="PETG">PETG</option>
            <option value="ABS">ABS</option>
            <option value="NYLON_CF">Fiber infused nylon</option>
          </select>
        </div>

        <div class="row">
          <span class="label">Color</span>
          <div class="swatch-list">
            {#each palette as c}
              <button
                class="swatch {meshColor === c ? 'selected' : ''}"
                style="--c: {c}"
                aria-label={`Color ${c}`}
                aria-pressed={meshColor === c}
                on:click={() => (meshColor = c)}
              />
            {/each}
          </div>
          <span class="mono">{meshColor}</span>
        </div>

        <div class="row">
          <label for="currency">Currency</label>
          <select id="currency" bind:value={selectedCurrency}>
            <option value="SEK">SEK (kr)</option>
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
          </select>
        </div>

        <div class="row">
          <label for="quantity">Quantity</label>
          <input id="quantity" type="number" min="1" step="1" bind:value={quantity} />
          <span class="mono">pcs</span>
        </div>

        <div class="row">
          <label for="fill">Fill (%)</label>
          <input id="fill" type="range" min="0" max="100" step="5" bind:value={fillPercent} />
          <span class="mono">{fillPercent}%</span>
        </div>
        
        <br/>
        <ul>
          <!-- <li><strong>Density:</strong> {material.density} g/cm³</li> -->
          <!-- <li><strong>Material Cost:</strong> {costPerKgConverted.toFixed(2)} {currency.symbol}/kg</li> -->
          <li><strong>Estimated weight (per):</strong> {estimatedGrams.toFixed(1)} g</li>
          <li><strong>Total weight:</strong> {estimatedGramsTotal.toFixed(1)} g</li>
          <br/>
          <li><strong>Estimated price (per):</strong> {estimatedPrice.toFixed(2)} {currency.code}</li>
          <li><strong>Total price:</strong> {estimatedPriceTotal.toFixed(2)} {currency.code}</li>
        </ul>
        <br/>
        <p class="note">Estimate assumes typical infill. Adjust Fill (%) as needed.</p>
      </div>

      <div class="stats">
        <ContactForm
          {lastFile}
          {lastModelInfo}
          {material}
          {meshColor}
          {qty}
          {fillPercent}
          {currency}
          {estimatedPrice}
          {estimatedPriceTotal}
          {estimatedGrams}
          {estimatedGramsTotal}
          {volumeCm3}
          disabled={!meshStats || !lastFile}
        />
      </div>
    {:else}
      <p class="hint">Drag and drop an .stl file onto the viewer.</p>
    {/if}
    
    
  </section>

  <section class="viewport">
    <canvas bind:this={canvas}></canvas>
    {#if isLoading}
      <div class="spinner-overlay" role="status" aria-live="polite" aria-busy="true">
        <div class="spinner"></div>
        <div class="spinner-text">Loading model…</div>
      </div>
    {/if}
  </section>
</main>

<style >
  main {
    display: flex;
    flex-direction: row;
    height: 100vh;
    background: #020617;
    color: #e2e8f0;
  }

  .sidebar {
    width: 320px;
    padding: 1.5rem;
    box-sizing: border-box;
    border-right: 1px solid #1e293b;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    overflow-y: scroll;
  }

  .sidebar h1 {
    margin: 0 0 0.5rem;
    font-size: 1.5rem;
    font-weight: 600;
  }

  .sidebar p {
    margin: 0;
    color: #94a3b8;
  }

  .hint {
    font-size: 0.875rem;
    margin-top: auto;
  }

  .file-input {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    border-radius: 0.5rem;
    border: 1px solid #334155;
    background: #0f172a;
    color: #f8fafc;
    cursor: pointer;
    transition: border-color 0.2s ease, background 0.2s ease;
    font-weight: 500;
    width: fit-content;
  }

  .file-input:hover {
    border-color: #38bdf8;
    background: #1e293b;
  }

  .file-input input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }


  .stats {
    background: rgba(15, 23, 42, 0.6);
    border: 1px solid #1e293b;
    border-radius: 0.75rem;
    padding: 1rem;
  }

  .stats .row {
    position: relative;
    display: grid;
    grid-template-columns: 100px 1fr auto;
    gap: 0.5rem;
    align-items: center;
    margin: 0.5rem 0;
  }

  .stats .row input {
    width: 80%;
  }

  .stats select,
  .stats input[type="range"] {
    width: 100%;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
    font-size: 0.85rem;
    color: #cbd5e1;
  }

  .note {
    color: #94a3b8;
    font-size: 0.8rem;
    margin: 0.5rem 0 0;
  }

  .stats h2 {
    margin: 0 0 0.5rem;
    font-size: 1.1rem;
  }

  .stats ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.3rem;
    font-size: 0.9rem;
  }

  .stats li strong {
    color: #cbd5f5;
    font-weight: 600;
  }

  .stats .swatch-list {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .stats .swatch {
    width: 22px;
    height: 22px;
    border-radius: 9999px;
    border: 2px solid #334155;
    background: var(--c);
    cursor: pointer;
    padding: 0;
  }

  .stats .swatch.selected,
  .stats .swatch:focus-visible {
    outline: none;
    border-color: #38bdf8;
    box-shadow: 0 0 0 2px #38bdf8;
  }

  .viewport {
    flex: 1;
    position: relative;
  }

  canvas {
    width: 100%;
    height: 100%;
    display: block;
  }

  .spinner-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    background: rgba(2, 6, 23, 0.35);
    backdrop-filter: blur(2px);
  }

  .spinner {
    width: 34px;
    height: 34px;
    border-radius: 9999px;
    border: 3px solid #334155;
    border-top-color: #38bdf8;
    animation: spin 0.8s linear infinite;
  }

  .spinner-text {
    color: #cbd5e1;
    font-size: 0.95rem;
  }

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
</style>
