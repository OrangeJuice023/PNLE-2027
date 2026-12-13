/* NLR 3D Lab: procedural Three.js anatomy + chemistry models.
   Custom orbit/zoom/click engine; works with the r149 UMD build from CDN.
   If THREE is unavailable, study notes + part lists still render. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const DEFS = [];
  function def(d) { DEFS.push(d); return d; }

  let currentId = 'heart';
  let three = null, renderer = null, scene = null, camera = null;
  let modelGroup = null, pickMeshes = [], partAnchors = {}, partInfo = {};
  let labelsOn = true, spinning = false, inited = false;
  let orbit = { theta: 0.7, phi: 1.05, dist: 10 };
  let selected = null;

  const BG = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 0x131c1a : 0xe8efec);

  function hasThree() { return typeof window.THREE !== 'undefined'; }

  function mat(color, opts) {
    const o = opts || {};
    return new three.MeshLambertMaterial({ color: color, transparent: !!o.alpha, opacity: o.alpha !== undefined ? o.alpha : 1 });
  }

  function helpers(group, reg) {
    const H = {};
    H.add = (mesh, part) => { mesh.userData.part = part || null; group.add(mesh); if (part) reg.push(mesh); return mesh; };
    H.sphere = (r, color, x, y, z, part, sx, sy, sz, alpha) => {
      const m = new three.Mesh(new three.SphereGeometry(r, 24, 18), mat(color, alpha === undefined ? null : { alpha }));
      m.position.set(x, y, z); m.scale.set(sx || 1, sy || 1, sz || 1);
      return H.add(m, part);
    };
    H.box = (w, h, d, color, x, y, z, part, alpha) => {
      const m = new three.Mesh(new three.BoxGeometry(w, h, d), mat(color, alpha === undefined ? null : { alpha }));
      m.position.set(x, y, z); return H.add(m, part);
    };
    H.cyl = (rt, rb, h, color, x, y, z, part, rx, rz) => {
      const m = new three.Mesh(new three.CylinderGeometry(rt, rb, h, 20), mat(color));
      m.position.set(x, y, z); m.rotation.x = rx || 0; m.rotation.z = rz || 0;
      return H.add(m, part);
    };
    H.cone = (r, h, color, x, y, z, part, rx) => {
      const m = new three.Mesh(new three.ConeGeometry(r, h, 18), mat(color));
      m.position.set(x, y, z); m.rotation.x = rx || 0;
      return H.add(m, part);
    };
    H.torus = (r, t, color, x, y, z, part, arc, rx, ry) => {
      const m = new three.Mesh(new three.TorusGeometry(r, t, 14, 28, arc || Math.PI * 2), mat(color));
      m.position.set(x, y, z); m.rotation.x = rx || 0; m.rotation.y = ry || 0;
      return H.add(m, part);
    };
    H.tube = (pts, r, color, part) => {
      const curve = new three.CatmullRomCurve3(pts.map((p) => new three.Vector3(p[0], p[1], p[2])));
      const m = new three.Mesh(new three.TubeGeometry(curve, 48, r, 10, false), mat(color));
      return H.add(m, part);
    };
    return H;
  }

  function init() {
    if (inited) return true;
    if (!hasThree()) { fallback('No THREE'); return false; }
    three = window.THREE;
    const wrap = $('vizCanvasWrap');
    try {
      renderer = new three.WebGLRenderer({ antialias: true });
    } catch (e) { fallback('WebGL unavailable'); return false; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    wrap.insertBefore(renderer.domElement, wrap.firstChild);
    scene = new three.Scene();
    scene.background = new three.Color(BG());
    camera = new three.PerspectiveCamera(45, 1, 0.1, 100);
    scene.add(new three.AmbientLight(0xffffff, 0.75));
    const key = new three.DirectionalLight(0xffffff, 0.9);
    key.position.set(5, 8, 6);
    scene.add(key);
    const fill = new three.DirectionalLight(0xdfeaff, 0.35);
    fill.position.set(-6, -3, -5);
    scene.add(fill);
    bindPointer(renderer.domElement);
    window.addEventListener('resize', resize);
    inited = true;
    setModel(currentId);
    resize();
    requestAnimationFrame(loop);
    return true;
  }

  function resize() {
    if (!renderer) return;
    const wrap = $('vizCanvasWrap');
    const w = Math.max(wrap.clientWidth, 50), h = Math.max(wrap.clientHeight, 50);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function bindPointer(canvas) {
    let dragging = false, moved = 0, lx = 0, ly = 0, pinch = 0;
    const down = (x, y) => { dragging = true; moved = 0; lx = x; ly = y; };
    const move = (x, y) => {
      if (!dragging) return;
      const dx = x - lx, dy = y - ly;
      moved += Math.abs(dx) + Math.abs(dy);
      orbit.theta -= dx * 0.008;
      orbit.phi = Math.max(0.15, Math.min(Math.PI - 0.15, orbit.phi - dy * 0.008));
      lx = x; ly = y;
    };
    canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); down(e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', (e) => move(e.clientX, e.clientY));
    canvas.addEventListener('pointerup', (e) => {
      dragging = false;
      if (moved < 6) clickAt(e.clientX, e.clientY);
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.dist = Math.max(4, Math.min(24, orbit.dist + e.deltaY * 0.01)); }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (pinch) orbit.dist = Math.max(4, Math.min(24, orbit.dist - (d - pinch) * 0.03));
        pinch = d;
      }
    }, { passive: false });
    canvas.addEventListener('touchend', () => { pinch = 0; });
  }

  function clickAt(cx, cy) {
    if (!renderer) return;
    const r = renderer.domElement.getBoundingClientRect();
    const mouse = new three.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new three.Raycaster();
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(pickMeshes, false);
    if (hits.length && hits[0].object.userData.part) selectPart(hits[0].object.userData.part);
    else selectPart(null);
  }

  function selectPart(name) {
    selected = name;
    pickMeshes.forEach((m) => {
      const on = name && m.userData.part === name;
      m.material.emissive = m.material.emissive || new three.Color(0x000000);
      m.material.emissive.setHex(on ? 0x333300 : 0x000000);
    });
    const info = $('vizInfo');
    if (!name || !partInfo[name]) {
      info.innerHTML = '<h3>Part notes</h3><p class="muted">Click any labeled part in the viewport.</p>';
      return;
    }
    info.innerHTML = '<h3>' + esc(name) + '</h3><p>' + esc(partInfo[name]) + '</p>';
  }

  function loop() {
    requestAnimationFrame(loop);
    if (!renderer || !scene) return;
    if (spinning) orbit.theta += 0.008;
    scene.background = new three.Color(BG());
    camera.position.set(
      orbit.dist * Math.sin(orbit.phi) * Math.sin(orbit.theta),
      orbit.dist * Math.cos(orbit.phi),
      orbit.dist * Math.sin(orbit.phi) * Math.cos(orbit.theta)
    );
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    drawLabels();
  }

  function drawLabels() {
    const layer = $('vizLabels');
    if (!labelsOn) { if (layer.innerHTML) layer.innerHTML = ''; return; }
    const r = renderer.domElement.getBoundingClientRect();
    let html = '';
    Object.keys(partAnchors).forEach((name) => {
      const v = partAnchors[name].clone().project(camera);
      if (v.z > 1) return;
      const x = (v.x * 0.5 + 0.5) * r.width, y = (-v.y * 0.5 + 0.5) * r.height;
      if (x < 0 || y < 0 || x > r.width || y > r.height) return;
      html += '<span class="viz-label" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px">' + esc(name) + '</span>';
    });
    layer.innerHTML = html;
  }

  function fallback(reason) {
    const fb = $('vizFallback');
    if (fb) { fb.hidden = false; fb.textContent = '3D view unavailable (' + reason + '). Part list and notes below still work.'; }
    renderSideFallback();
  }
  function renderSideFallback() {
    const d = DEFS.find((x) => x.id === currentId);
    if (!d) return;
    $('vizTitle').textContent = d.name;
    $('vizInfo').innerHTML = '<h3>' + esc(d.name) + ' — parts</h3>' + d.parts.map((p) =>
      '<p><strong>' + esc(p.name) + ':</strong> ' + esc(p.blurb) + '</p>').join('');
    $('vizNotes').innerHTML = d.notes;
  }

  // ---------------- Heart ----------------
  def({ id: 'heart', name: 'Heart', tags: 'cardiac chambers valves aorta F1 N31',
    parts: [
      { name: 'Right atrium', blurb: 'Receives deoxygenated blood from the venae cavae; feeds the right ventricle through the tricuspid valve.' },
      { name: 'Right ventricle', blurb: 'Pumps deoxygenated blood through the pulmonic valve into the pulmonary trunk toward the lungs.' },
      { name: 'Left atrium', blurb: 'Receives oxygenated blood from four pulmonary veins; feeds the left ventricle through the mitral valve.' },
      { name: 'Left ventricle', blurb: 'Thickest wall; ejects oxygenated blood through the aortic valve into the aorta. Failure here floods the lungs.' },
      { name: 'Aorta', blurb: 'Largest artery; arch branches feed the head and arms before descending to the body.' },
      { name: 'Pulmonary trunk', blurb: 'Only artery carrying deoxygenated blood — splits into left and right pulmonary arteries.' },
      { name: 'Venae cavae', blurb: 'SVC (above) and IVC (below) return systemic venous blood to the right atrium.' },
      { name: 'Pulmonary veins', blurb: 'Only veins carrying oxygenated blood — four of them drain into the left atrium.' },
      { name: 'Valves', blurb: 'Tricuspid → pulmonic → mitral → aortic. S1 = AV valves shut; S2 = semilunar valves shut.' },
      { name: 'Coronary arteries', blurb: 'LAD (widowmaker), RCA, and circumflex feed the myocardium in diastole. LAD occlusion = massive anterior MI.' },
      { name: 'Aortic arch branches', blurb: 'Brachiocephalic, left common carotid, left subclavian — in that order. They feed the arms, head, and brain.' },
      { name: 'Chordae tendineae', blurb: 'Heart strings anchoring AV valves to papillary muscles. Rupture (MI, endocarditis) = sudden murmur + failure.' },
      { name: 'Fossa ovalis', blurb: 'Sealed remnant of the fetal foramen ovale on the septum. A leftover hole (PFO) can pass paradoxical clots.' }
    ],
    notes: '<h3>Heart — study notes (F1 · N31)</h3><ul><li>Flow: vena cava → RA → tricuspid → RV → pulmonic → lungs → pulmonary veins → LA → mitral → LV → aortic → aorta.</li><li>Coronary arteries fill in <strong>diastole</strong> — tachycardia starves the myocardium.</li><li>Left-sided failure: lungs (crackles, orthopnea). Right-sided: body (JVD, edema).</li><li>Orientation: model faces you, so the viewer-right chambers are the patient-left heart.</li><li><strong>LAD = widowmaker.</strong> Anterior MI shows V1–V4 ST elevation; inferior MI (RCA) shows II, III, aVF.</li><li>Arch branches: <strong>b</strong>rachiocephalic, <strong>c</strong>arotid, <strong>s</strong>ubclavian — brains before shoulders.</li></ul>',
    build(H) {
      H.sphere(1.05, 0xb03a2e, -0.6, -0.4, 0, 'Right ventricle', 1, 1.15, 0.95);
      H.sphere(1.15, 0x922b21, 0.6, -0.4, 0.1, 'Left ventricle', 1, 1.2, 0.95);
      H.sphere(0.68, 0xcd6152, -1.1, 0.75, 0, 'Right atrium');
      H.sphere(0.66, 0xa93226, 1.1, 0.8, -0.15, 'Left atrium');
      H.torus(0.75, 0.22, 0xe74c3c, 0.35, 1.45, 0, 'Aorta', Math.PI);
      H.cyl(0.22, 0.22, 1.3, 0xe74c3c, 1.05, 0.9, 0, 'Aorta');
      H.cyl(0.24, 0.28, 1.2, 0x5dade2, -0.75, 1.0, 0.25, 'Pulmonary trunk', 0, 0.35);
      H.cyl(0.2, 0.2, 0.9, 0x85c1e9, -1.1, 1.7, 0, 'Venae cavae');
      H.cyl(0.2, 0.2, 0.7, 0x85c1e9, -1.1, -1.35, 0, 'Venae cavae');
      H.cyl(0.12, 0.12, 0.6, 0xec7063, 1.55, 1.15, -0.15, 'Pulmonary veins', 0, 0.9);
      H.cyl(0.12, 0.12, 0.6, 0xec7063, 1.5, 0.45, -0.3, 'Pulmonary veins', 0, 1.1);
      H.torus(0.28, 0.08, 0xf9e79f, -0.85, 0.05, 0.1, 'Valves');
      H.torus(0.28, 0.08, 0xf9e79f, 0.85, 0.05, 0.0, 'Valves');
      H.torus(0.2, 0.07, 0xf9e79f, 0.35, 1.15, 0.15, 'Valves');
      H.tube([[-0.1, 0.5, 1.0], [-0.05, -0.3, 1.15], [0, -1.25, 0.85]], 0.06, 0xff6b5e, 'Coronary arteries');
      H.tube([[-1.0, 0.3, 0.6], [-1.18, -0.4, 0.7], [-0.9, -1.1, 0.5]], 0.06, 0xff6b5e, 'Coronary arteries');
      H.tube([[0.9, 0.4, 0.6], [1.2, -0.2, 0.6], [1.0, -0.85, 0.4]], 0.06, 0xff6b5e, 'Coronary arteries');
      H.sphere(0.09, 0xff6b5e, -0.05, -0.6, 1.14, 'Coronary arteries');
      H.sphere(0.09, 0xff6b5e, -1.1, -0.7, 0.62, 'Coronary arteries');
      H.cyl(0.09, 0.09, 0.55, 0xe74c3c, -0.05, 2.35, 0, 'Aortic arch branches');
      H.cyl(0.08, 0.08, 0.55, 0xe74c3c, 0.35, 2.4, 0, 'Aortic arch branches');
      H.cyl(0.08, 0.08, 0.55, 0xe74c3c, 0.72, 2.32, 0, 'Aortic arch branches');
      H.tube([[-0.85, 0.0, 0.1], [-0.78, -0.5, 0.12], [-0.7, -0.95, 0.15]], 0.03, 0xfdebd0, 'Chordae tendineae');
      H.tube([[-0.95, 0.0, 0.0], [-0.9, -0.5, 0.0], [-0.85, -0.95, 0.05]], 0.03, 0xfdebd0, 'Chordae tendineae');
      H.tube([[0.85, 0.0, 0.0], [0.8, -0.5, 0.05], [0.72, -0.95, 0.1]], 0.03, 0xfdebd0, 'Chordae tendineae');
      H.tube([[0.95, 0.0, -0.1], [0.9, -0.5, -0.08], [0.85, -0.95, -0.05]], 0.03, 0xfdebd0, 'Chordae tendineae');
      H.sphere(0.18, 0xf5cba7, -1.05, 0.75, 0.58, 'Fossa ovalis', 1, 1, 0.35);
    } });

  // ---------------- Lungs ----------------
  def({ id: 'lungs', name: 'Lungs & Airways', tags: 'respiratory trachea bronchi alveoli F2 N32',
    parts: [
      { name: 'Trachea', blurb: 'C-ringed airway conducting air to the carina; inspiration is driven by the diaphragm.' },
      { name: 'Main bronchi', blurb: 'Right is wider/steeper — aspirated objects usually land in the right lung.' },
      { name: 'Right lung', blurb: 'Three lobes; good lung down maximizes perfusion (V/Q matching).' },
      { name: 'Left lung', blurb: 'Two lobes with a cardiac notch for the heart.' },
      { name: 'Bronchioles', blurb: 'Small airways that spasm in asthma; site of bronchodilator action.' },
      { name: 'Alveoli', blurb: 'Gas-exchange sacs; surfactant keeps them open. Diffusion: O2 in, CO2 out.' },
      { name: 'Diaphragm', blurb: 'Main muscle of inspiration; flattens to draw air in.' },
      { name: 'Fissures & lobes', blurb: 'Right lung: 3 lobes (2 fissures). Left lung: 2 lobes (1 fissure) with a cardiac notch. TB loves the upper lobes.' },
      { name: 'Carina', blurb: 'Keel at the bifurcation (T4–T5) — the most sensitive cough trigger. Widened/flattened by cancer or enlarged nodes.' },
      { name: 'Pleura', blurb: 'Visceral + parietal membranes with lubricating fluid. Parietal pleura feels pain (pleuritic pain); fluid in the space = dullness on percussion.' },
      { name: 'Pulmonary vessels', blurb: 'Pulmonary arteries carry DEOXYGENATED blood to lungs; pulmonary veins return OXYGENATED blood — the great reversed pair.' }
    ],
    notes: '<h3>Lungs — study notes (F2 · N32)</h3><ul><li>Aspiration favors the <strong>right</strong> main bronchus (wider, more vertical).</li><li>Surfactant lowers surface tension; loss = alveolar collapse (RDS).</li><li>COPD retainers: target SpO2 <strong>88–92%</strong>, controlled O2.</li><li>Silent chest + hypoxia = no air moving = emergency.</li><li>Carina sits at <strong>T4–T5</strong>; a widened carinal angle hints at mass or nodes.</li><li>Pleuritic pain = parietal pleura; effusion = absent sounds + dullness + thoracentesis workup.</li></ul>',
    build(H) {
      H.cyl(0.22, 0.22, 1.7, 0xaab7b8, 0, 1.75, 0, 'Trachea');
      H.cyl(0.16, 0.16, 1.1, 0xd98880, -0.55, 0.75, 0, 'Main bronchi', 0, 0.6);
      H.cyl(0.15, 0.15, 1.2, 0xd98880, 0.55, 0.75, 0, 'Main bronchi', 0, -0.7);
      H.sphere(1.1, 0xf1948a, -1.35, -0.4, 0, 'Right lung', 0.85, 1.3, 0.8);
      H.sphere(0.98, 0xf5b7b1, 1.3, -0.4, 0, 'Left lung', 0.8, 1.25, 0.8);
      H.tube([[-0.9, 0.3, 0], [-1.2, -0.2, 0.1], [-1.35, -0.8, 0]], 0.07, 0xe6b0aa, 'Bronchioles');
      H.tube([[-0.9, 0.3, 0], [-1.5, -0.1, -0.1], [-1.7, -0.7, 0]], 0.06, 0xe6b0aa, 'Bronchioles');
      H.tube([[0.9, 0.3, 0], [1.2, -0.2, 0], [1.3, -0.8, 0]], 0.07, 0xe6b0aa, 'Bronchioles');
      H.sphere(0.14, 0xfdebd0, -1.35, -1.15, 0.15, 'Alveoli');
      H.sphere(0.12, 0xfdebd0, -1.6, -1.05, -0.1, 'Alveoli');
      H.sphere(0.12, 0xfdebd0, -1.1, -1.0, -0.15, 'Alveoli');
      H.sphere(0.13, 0xfdebd0, 1.3, -1.1, 0.1, 'Alveoli');
      H.sphere(0.11, 0xfdebd0, 1.55, -1.0, -0.1, 'Alveoli');
      H.cyl(2.35, 2.35, 0.18, 0x935116, 0, -2.0, 0, 'Diaphragm');
      H.torus(0.88, 0.03, 0xb03a2e, -1.35, -0.1, 0, 'Fissures & lobes');
      H.torus(0.8, 0.03, 0xb03a2e, -1.35, -0.75, 0, 'Fissures & lobes');
      H.torus(0.78, 0.03, 0xb03a2e, 1.3, -0.35, 0, 'Fissures & lobes');
      H.sphere(0.13, 0xca6f1e, 0, 0.72, 0, 'Carina');
      H.sphere(1.1, 0xaed6f1, -1.35, -0.4, 0, 'Pleura', 0.92, 1.37, 0.87, 0.13);
      H.sphere(0.98, 0xaed6f1, 1.3, -0.4, 0, 'Pleura', 0.87, 1.32, 0.87, 0.13);
      H.tube([[0, 0.25, 0.35], [-0.5, 0.0, 0.3], [-1.0, -0.15, 0.2]], 0.09, 0x5dade2, 'Pulmonary vessels');
      H.tube([[0, 0.25, 0.35], [0.5, 0.0, 0.3], [1.0, -0.15, 0.2]], 0.09, 0x5dade2, 'Pulmonary vessels');
      H.tube([[-1.0, -0.5, -0.3], [-0.5, -0.3, -0.35], [0, -0.2, -0.35]], 0.06, 0xec7063, 'Pulmonary vessels');
      H.tube([[1.0, -0.5, -0.3], [0.5, -0.3, -0.35], [0.1, -0.2, -0.35]], 0.06, 0xec7063, 'Pulmonary vessels');
      H.tube([[-0.9, 0.3, 0], [-1.3, 0.1, 0.2], [-1.6, 0.3, 0.1]], 0.05, 0xe6b0aa, 'Bronchioles');
      H.tube([[0.9, 0.3, 0], [1.25, 0.1, 0.2], [1.5, 0.3, 0.1]], 0.05, 0xe6b0aa, 'Bronchioles');
      H.sphere(0.1, 0xfdebd0, -1.7, 0.35, 0.1, 'Alveoli');
      H.sphere(0.1, 0xfdebd0, -0.95, 0.5, 0.2, 'Alveoli');
      H.sphere(0.1, 0xfdebd0, 1.6, 0.35, 0.1, 'Alveoli');
      H.sphere(0.1, 0xfdebd0, 0.95, 0.5, -0.1, 'Alveoli');
    } });

  // ---------------- Nephron ----------------
  def({ id: 'nephron', name: 'Nephron', tags: 'renal kidney glomerulus tubule F3 N43',
    parts: [
      { name: 'Glomerulus', blurb: 'Capillary tuft filtering ~180 L/day. GFR 90–120 mL/min; creatinine rise = filtration failing.' },
      { name: 'Bowman capsule', blurb: 'Cup catching filtrate around the glomerulus.' },
      { name: 'Proximal tubule', blurb: 'Reabsorbs ~65% of filtrate: glucose, amino acids, most Na and water.' },
      { name: 'Loop of Henle', blurb: 'Countercurrent multiplier building medullary gradient; ADH acts downstream of it. Loop diuretics act here.' },
      { name: 'Distal tubule', blurb: 'Aldosterone-sensitive Na reabsorption with K/H loss; thiazides act here.' },
      { name: 'Collecting duct', blurb: 'ADH-controlled water reabsorption — final urine concentration.' },
      { name: 'Afferent & efferent arterioles', blurb: 'Afferent is WIDER than efferent — that pressure gap drives GFR. ACE inhibitors dilate the efferent side: GFR and creatinine must be watched.' },
      { name: 'Vasa recta', blurb: 'Hairpin capillaries hugging the loop of Henle — countercurrent exchangers that preserve the medullary gradient.' },
      { name: 'Cortex & medulla', blurb: 'Glomeruli live in the outer cortex; loops and collecting ducts dive into the inner medulla, where urine concentrates.' },
      { name: 'Papilla & calyx', blurb: 'Urine drips from the papilla into the minor calyx → major calyx → renal pelvis → ureter. Stones lodge at narrow points.' }
    ],
    notes: '<h3>Nephron — study notes (F3 · N43)</h3><ul><li>ADH saves <strong>water</strong>; aldosterone saves <strong>Na/water</strong>, wastes <strong>K/H</strong>.</li><li>Loop diuretics (furosemide) → watch K, BP, ototoxicity. Thiazides → watch Na/K, gout, glucose.</li><li>1 kg weight change = 1 L fluid. UO &lt; 30 mL/hr = red flag.</li><li>AKI oliguria is often reversible — find prerenal, intrarenal, or postrenal cause.</li><li><strong>Afferent &gt; efferent</strong> keeps GFR up. ACE-I + rising creatinine + high K+ = hold and call.</li><li>Urine path: papilla → calyx → pelvis → ureter → bladder → urethra.</li></ul>',
    build(H) {
      H.sphere(0.55, 0xe74c3c, -1.7, 1.3, 0, 'Glomerulus');
      H.sphere(0.2, 0xc0392b, -1.55, 1.45, 0.25, 'Glomerulus');
      H.sphere(0.2, 0xc0392b, -1.85, 1.15, -0.2, 'Glomerulus');
      H.torus(0.72, 0.12, 0xf5cba7, -1.7, 1.3, 0, 'Bowman capsule');
      H.tube([[-1.7, 0.6, 0], [-1.2, 0.3, 0.2], [-1.4, -0.1, -0.1], [-1.0, -0.3, 0]], 0.12, 0xf4d03f, 'Proximal tubule');
      H.tube([[-1.0, -0.3, 0], [-0.9, -1.4, 0], [-0.5, -1.7, 0]], 0.11, 0x5dade2, 'Loop of Henle');
      H.tube([[-0.5, -1.7, 0], [-0.1, -1.4, 0], [0.0, -0.2, 0]], 0.11, 0xe74c3c, 'Loop of Henle');
      H.tube([[0.0, -0.2, 0], [0.4, 0.2, 0.15], [0.2, 0.6, -0.1], [0.6, 0.9, 0]], 0.11, 0x58d68d, 'Distal tubule');
      H.cyl(0.2, 0.2, 2.6, 0xa9cce3, 1.3, 0.1, 0, 'Collecting duct');
      H.tube([[0.6, 0.9, 0], [1.0, 0.7, 0], [1.3, 0.5, 0]], 0.1, 0x58d68d, 'Distal tubule');
      H.tube([[-2.6, 1.0, 0], [-2.2, 1.15, 0], [-1.9, 1.28, 0]], 0.14, 0xe74c3c, 'Afferent & efferent arterioles');
      H.tube([[-1.5, 1.32, 0], [-1.2, 1.45, 0], [-0.9, 1.5, 0]], 0.08, 0xec7063, 'Afferent & efferent arterioles');
      H.tube([[-0.35, -0.4, 0.25], [-0.3, -1.3, 0.25], [-0.15, -1.55, 0.25]], 0.05, 0xe74c3c, 'Vasa recta');
      H.tube([[-0.15, -1.55, 0.25], [0.05, -1.3, 0.25], [0.1, -0.4, 0.25]], 0.05, 0x5dade2, 'Vasa recta');
      H.box(5.2, 1.5, 1.6, 0xf0c27a, -0.2, 1.35, -0.9, 'Cortex & medulla', 0.12);
      H.box(5.2, 2.6, 1.6, 0xe67e22, -0.2, -0.75, -0.9, 'Cortex & medulla', 0.12);
      H.cone(0.22, 0.4, 0xa9cce3, 1.3, -1.4, 0, 'Papilla & calyx', Math.PI);
      H.torus(0.3, 0.08, 0x7fb3d5, 1.3, -1.65, 0, 'Papilla & calyx');
    } });

  // ---------------- Brain ----------------
  def({ id: 'brain', name: 'Brain', tags: 'neuro lobes cerebellum stroke F4 N41',
    parts: [
      { name: 'Frontal lobe', blurb: 'Judgment, planning, motor cortex, Broca speech area. Injury: disinhibition, expressive aphasia.' },
      { name: 'Parietal lobe', blurb: 'Sensory cortex, spatial awareness. Right-side injury: left neglect.' },
      { name: 'Temporal lobe', blurb: 'Hearing, memory, Wernicke comprehension area. Injury: receptive aphasia.' },
      { name: 'Occipital lobe', blurb: 'Visual cortex. Injury: cortical blindness, visual field cuts.' },
      { name: 'Cerebellum', blurb: 'Balance and coordination. Injury: ataxia, wide-based gait.' },
      { name: 'Brainstem', blurb: 'Midbrain, pons, medulla: breathing, HR, consciousness relay. Damage is often fatal.' },
      { name: 'Corpus callosum', blurb: 'Bridge linking the hemispheres through the longitudinal fissure. Split-brain surgery for epilepsy cuts it.' },
      { name: 'Thalamus & hypothalamus', blurb: 'Thalamus relays nearly all sensory input; hypothalamus runs temperature, hunger, thirst, and pituitary control.' },
      { name: 'Pituitary gland', blurb: 'Pea-sized master gland on its stalk: anterior hormones (GH, TSH, ACTH, FSH/LH, prolactin) + posterior ADH/oxytocin storage.' },
      { name: 'Circle of Willis', blurb: 'Arterial ring at the base joining carotid and vertebral supply — stroke collateral. Aneurysms here rupture into thunderclap SAH.' },
      { name: 'Meninges', blurb: 'Dura, arachnoid, pia wrapping the brain. Infection = meningitis: stiff neck, Kernig/Brudzinski, photophobia.' }
    ],
    notes: '<h3>Brain — study notes (F4 · N41)</h3><ul><li>Left stroke: aphasia + right weakness + cautious. Right stroke: neglect + impulsivity.</li><li>Broca = cannot speak. Wernicke = cannot understand.</li><li>Cushing triad (wide pulse pressure, bradycardia, irregular breathing) = herniation warning.</li><li>GCS ≤ 8 → intubate. CPP = MAP − ICP, keep ≥ 60.</li><li>Pituitary: anterior makes <strong>GH, TSH, ACTH, FSH/LH, prolactin</strong>; posterior stores <strong>ADH + oxytocin</strong>.</li><li>Worst-headache-of-life + stiff neck = ruptured aneurysm/SAH until proven otherwise.</li></ul>',
    build(H) {
      H.sphere(1.0, 0xe8a598, 0, 0.35, 0.75, 'Frontal lobe', 1.15, 1.0, 1.0);
      H.sphere(1.0, 0xdf8f7f, 0, 1.05, -0.25, 'Parietal lobe', 1.15, 0.9, 1.0);
      H.sphere(0.62, 0xd4765f, -0.95, 0.1, 0.15, 'Temporal lobe', 0.9, 1.0, 1.1);
      H.sphere(0.62, 0xd4765f, 0.95, 0.1, 0.15, 'Temporal lobe', 0.9, 1.0, 1.1);
      H.sphere(0.85, 0xc96a54, 0, 0.55, -1.1, 'Occipital lobe', 1.0, 0.95, 0.9);
      H.sphere(0.5, 0xb85c48, -0.4, -0.75, -0.9, 'Cerebellum');
      H.sphere(0.5, 0xb85c48, 0.4, -0.75, -0.9, 'Cerebellum');
      H.cyl(0.28, 0.34, 1.0, 0xa0522d, 0, -1.15, -0.1, 'Brainstem');
      H.torus(0.5, 0.1, 0xf3d9c8, 0, 0.45, 0.1, 'Parietal lobe');
      H.box(0.14, 0.4, 1.9, 0x7b241c, 0, 1.2, -0.1, 'Corpus callosum');
      H.tube([[0, 0.9, 0.6], [0, 0.98, 0], [0, 0.9, -0.6]], 0.12, 0xfdfefe, 'Corpus callosum');
      H.sphere(0.3, 0xd98880, -0.26, 0.1, 0, 'Thalamus & hypothalamus', 1, 1.1, 1.2);
      H.sphere(0.3, 0xd98880, 0.26, 0.1, 0, 'Thalamus & hypothalamus', 1, 1.1, 1.2);
      H.sphere(0.15, 0xaf601a, 0, -0.28, 0.1, 'Thalamus & hypothalamus');
      H.sphere(0.13, 0xc0392b, 0, -0.58, 0.35, 'Pituitary gland');
      H.cyl(0.05, 0.05, 0.35, 0xcd6152, 0, -0.38, 0.28, 'Pituitary gland', 0.5, 0);
      H.torus(0.55, 0.07, 0xe74c3c, 0, -0.52, -0.1, 'Circle of Willis', Math.PI * 2, Math.PI / 2, 0);
      H.cyl(0.05, 0.05, 0.4, 0xe74c3c, -0.3, -0.35, -0.1, 'Circle of Willis');
      H.cyl(0.05, 0.05, 0.4, 0xe74c3c, 0.3, -0.35, -0.1, 'Circle of Willis');
      H.cyl(0.05, 0.05, 0.4, 0xe74c3c, 0, -0.35, -0.55, 'Circle of Willis');
      H.sphere(1.0, 0xd6dbdf, 0, 0.5, 0, 'Meninges', 1.3, 1.15, 1.25, 0.1);
    } });

  // ---------------- Electrolytes ----------------
  def({ id: 'lytes', name: 'Electrolytes (Na K Ca Mg)', tags: 'chemistry sodium potassium calcium magnesium F3',
    parts: [
      { name: 'Sodium Na+', blurb: 'Normal 135–145 mEq/L. Rules water balance; both extremes alter mental status (confusion, seizures).' },
      { name: 'Potassium K+', blurb: 'Normal 3.5–5.0 mEq/L. Rules cardiac excitability; hyperkalemia (peaked T) can arrest the heart.' },
      { name: 'Calcium Ca2+', blurb: 'Normal 9–10.5 mg/dL. Low: Chvostek/Trousseau twitching. High: stones, bones, groans, confusion.' },
      { name: 'Magnesium Mg2+', blurb: 'Normal 1.3–2.1 mEq/L. Low: tremors, seizures. On MgSO4 watch DTRs, RR, UO; antidote calcium gluconate.' },
      { name: 'Cell membrane', blurb: 'Phospholipid bilayer dividing the compartments. Only select ions cross — mostly through pumps and channels.' },
      { name: 'Na+/K+ pump', blurb: '3 Na+ out, 2 K+ in per ATP — the gradient battery of every cell. Digoxin blocks it (hence the K+ link in toxicity).' },
      { name: 'ECF zone', blurb: 'Extracellular fluid: Na+ rules here (135–145). Na+ shifts drag water — both extremes change mental status.' },
      { name: 'ICF zone', blurb: 'Intracellular fluid: K+ rules here (~140 inside vs 3.5–5 outside). Insulin and alkalosis drive K+ into cells.' }
    ],
    notes: '<h3>Electrolytes — study notes (F3)</h3><ul><li>Na problems show in the <strong>brain</strong>; K problems in the <strong>heart and muscles</strong>.</li><li>Hypokalemia + digoxin = toxicity risk. Never IV-push potassium.</li><li>Bar height in the model mirrors relative serum concentration scale.</li><li>MgSO4: DTRs present, RR ≥ 12, UO ≥ 30 — or stop and call.</li><li>Pump chant: <strong>3 Na out, 2 K in</strong>. Digoxin poisons the pump — hypokalemia makes toxicity likelier.</li><li>Acidosis pushes K+ OUT of cells (high serum K+); alkalosis pulls it IN.</li></ul>',
    build(H) {
      const ions = [
        ['Sodium Na+', 0xf4d03f, -2.4, 1.9],
        ['Calcium Ca2+', 0x5dade2, 0.8, 1.3],
        ['Magnesium Mg2+', 0xec7063, 2.4, 0.8]
      ];
      ions.forEach((ion) => {
        const name = ion[0], col = ion[1], x = ion[2], bar = ion[3];
        H.sphere(0.5, col, x, 0.6, 0, name);
        H.sphere(0.14, 0xd6eaf8, x + 0.65, 0.9, 0.2, name);
        H.sphere(0.14, 0xd6eaf8, x - 0.6, 0.4, -0.25, name);
        H.sphere(0.14, 0xd6eaf8, x + 0.1, 1.35, -0.2, name);
        H.box(0.5, bar, 0.5, col, x, -1.3 - bar / 2 + 0.9, 0, name);
      });
      H.sphere(0.5, 0x58d68d, -0.8, -1.1, 0, 'Potassium K+');
      H.sphere(0.14, 0xd6eaf8, -0.15, -0.8, 0.2, 'Potassium K+');
      H.sphere(0.14, 0xd6eaf8, -1.4, -1.3, -0.25, 'Potassium K+');
      H.sphere(0.14, 0xd6eaf8, -0.7, -1.75, -0.2, 'Potassium K+');
      H.box(0.5, 0.9, 0.5, 0x58d68d, -0.8, -2.35, 0, 'Potassium K+');
      H.box(6.2, 1.6, 1.6, 0x5dade2, 0, 0.7, 0, 'ECF zone', 0.07);
      H.box(6.2, 1.9, 1.6, 0x58d68d, 0, -1.5, 0, 'ICF zone', 0.07);
      H.torus(2.9, 0.07, 0xd4ac0d, 0, -0.4, 0, 'Cell membrane', Math.PI * 2, Math.PI / 2, 0);
      H.sphere(0.07, 0xf9e79f, -2.2, -0.32, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, -1.4, -0.32, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, -0.2, -0.32, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, 0.6, -0.32, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, 2.4, -0.32, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, -1.8, -0.48, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, -0.6, -0.48, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, 0.2, -0.48, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, 1.0, -0.48, 0, 'Cell membrane');
      H.sphere(0.07, 0xf9e79f, 2.8, -0.48, 0, 'Cell membrane');
      H.box(0.45, 0.7, 0.45, 0x1abc9c, 1.7, -0.4, 0, 'Na+/K+ pump');
      H.sphere(0.08, 0xf4d03f, 1.55, 0.05, 0, 'Na+/K+ pump');
      H.sphere(0.08, 0xf4d03f, 1.7, 0.15, 0, 'Na+/K+ pump');
      H.sphere(0.08, 0xf4d03f, 1.85, 0.05, 0, 'Na+/K+ pump');
      H.sphere(0.08, 0x58d68d, 1.62, -0.8, 0, 'Na+/K+ pump');
      H.sphere(0.08, 0x58d68d, 1.78, -0.8, 0, 'Na+/K+ pump');
      H.box(6.4, 0.12, 1.2, 0x7f8c8d, 0, -2.9, 0, null);
    } });

  // ---------------- IV fluids ----------------
  def({ id: 'ivfluids', name: 'IV Solutions', tags: 'chemistry fluids isotonic PNSS LR D5 F3',
    parts: [
      { name: 'PNSS 0.9% NaCl', blurb: 'Isotonic (308 mOsm). Stays in vessels — resuscitation, shock, DKA fluids. Watch for overload and hyperchloremic acidosis.' },
      { name: 'Lactated Ringer', blurb: 'Isotonic, buffered with lactate. Burns, trauma, GI losses. Avoid in liver failure and with blood (calcium).' },
      { name: 'D5W', blurb: 'Isotonic in bag, hypotonic in body once dextrose is used — shifts water into cells. Never for resuscitation or brain injury.' },
      { name: 'Shift arrows', blurb: 'Isotonic: fluid stays put. Hypotonic: into cells. Hypertonic (3% NaCl): pulls into vessels — brain edema use.' },
      { name: 'RBC: normal', blurb: 'In isotonic PNSS/LR the red cell keeps its disc shape — no net water shift. This is the resuscitation target.' },
      { name: 'RBC: swollen', blurb: 'In hypotonic fluid (D5W in the body) water floods the cell — swelling then hemolysis. Why D5W never resuscitates.' },
      { name: 'RBC: crenated', blurb: 'In hypertonic fluid (3% NaCl) water leaves the cell — shriveled crenation. Useful for cerebral edema, dangerous in excess.' }
    ],
    notes: '<h3>IV fluids — study notes (F3)</h3><ul><li><strong>Isotonic</strong> (PNSS, LR): resuscitate — fluid stays intravascular.</li><li><strong>Hypotonic</strong> (0.45 NaCl, D5W in body): hydrates cells — banned in head injury/stroke.</li><li><strong>Hypertonic</strong> (3% NaCl, D5LR): pulls water to vessels — cerebral edema, severe hyponatremia.</li><li>D5W is a drug diluent and free-water source, not a volume expander.</li><li>RBC chant: <strong>iso = same, hypo = swell and burst, hyper = shrink and wrinkle</strong>.</li><li>3% NaCl and mannitol pull water out of swollen brain tissue — watch Na+ and lungs.</li></ul>',
    build(H) {
      const bags = [
        ['PNSS 0.9% NaCl', 0x85c1e9, -2.2],
        ['Lactated Ringer', 0x82e0aa, 0],
        ['D5W', 0xf9e79f, 2.2]
      ];
      bags.forEach((b) => {
        const name = b[0], col = b[1], x = b[2];
        H.box(1.3, 1.8, 0.5, col, x, 0.3, 0, name);
        H.box(1.1, 0.5, 0.52, 0xffffff, x, 1.0, 0, name);
        H.cyl(0.09, 0.09, 0.5, 0xd5dbdb, x, -0.85, 0, name);
        H.cyl(0.16, 0.16, 0.35, 0xd5dbdb, x, -1.25, 0, name);
      });
      H.cone(0.22, 0.6, 0x2e86c1, -2.2, -2.1, 0, 'Shift arrows', Math.PI);
      H.cone(0.22, 0.6, 0x2e86c1, 0, -2.1, 0, 'Shift arrows', Math.PI);
      H.cone(0.22, 0.6, 0xca6f1e, 2.2, -2.1, 0, 'Shift arrows', 0);
      H.sphere(0.07, 0xffffff, -2.45, 0.35, 0.1, 'PNSS 0.9% NaCl');
      H.sphere(0.07, 0xffffff, -2.2, 0.0, -0.1, 'PNSS 0.9% NaCl');
      H.sphere(0.07, 0xffffff, -1.95, 0.45, 0.1, 'PNSS 0.9% NaCl');
      H.sphere(0.07, 0xffffff, -2.3, 0.6, 0.0, 'PNSS 0.9% NaCl');
      H.sphere(0.07, 0xffffff, -2.05, 0.2, 0.15, 'PNSS 0.9% NaCl');
      H.sphere(0.07, 0xffffff, -2.5, -0.15, -0.1, 'PNSS 0.9% NaCl');
      H.sphere(0.07, 0xffffff, -0.2, 0.3, 0.1, 'Lactated Ringer');
      H.sphere(0.07, 0xffffff, 0.1, 0.0, -0.1, 'Lactated Ringer');
      H.sphere(0.07, 0xffffff, 0.25, 0.5, 0.1, 'Lactated Ringer');
      H.sphere(0.07, 0xffffff, -0.05, -0.2, 0.0, 'Lactated Ringer');
      H.sphere(0.07, 0xffffff, 2.1, 0.3, 0.1, 'D5W');
      H.sphere(0.07, 0xffffff, 2.35, -0.1, -0.1, 'D5W');
      H.sphere(0.3, 0xe74c3c, -2.2, -3.1, 0, 'RBC: normal', 1, 0.45, 1);
      H.sphere(0.34, 0xf1948a, 0, -3.1, 0, 'RBC: swollen');
      H.sphere(0.24, 0x922b21, 2.2, -3.1, 0, 'RBC: crenated');
      H.sphere(0.06, 0x922b21, 2.02, -2.95, 0.1, 'RBC: crenated');
      H.sphere(0.06, 0x922b21, 2.38, -2.95, -0.1, 'RBC: crenated');
      H.sphere(0.06, 0x922b21, 2.2, -2.88, 0.15, 'RBC: crenated');
      H.box(6.6, 0.12, 1.0, 0x7f8c8d, 0, -2.6, 0, null);
      H.box(6.6, 0.12, 1.0, 0x7f8c8d, 0, -3.55, 0, null);
    } });

  // ---------------- Acid-base ----------------
  def({ id: 'acidbase', name: 'Acid-Base Balance', tags: 'chemistry ABG pH compensation F2 N42',
    parts: [
      { name: 'pH scale', blurb: 'Normal arterial pH 7.35–7.45. Below = acidosis, above = alkalosis. Marker shows 7.40.' },
      { name: 'CO2 · lungs', blurb: 'Respiratory arm: PaCO2 35–45. Blow off CO2 (alkalosis) or retain it (acidosis). Fast compensation in minutes.' },
      { name: 'HCO3 · kidneys', blurb: 'Metabolic arm: HCO3 22–26. Kidneys retain or dump bicarb. Slow compensation over days.' },
      { name: 'Seesaw', blurb: 'Compensation: the healthy system tilts to balance the sick one. ROME: Respiratory Opposite, Metabolic Equal.' },
      { name: 'Normal pH band', blurb: 'Arterial pH 7.35–7.45. Below = acidemia, above = alkalemia. The marker shows the ideal 7.40.' },
      { name: 'ROME: Respiratory Opposite', blurb: 'Lung disorders move pH and CO2 in OPPOSITE directions: CO2 up → pH down (acidosis); CO2 down → pH up.' },
      { name: 'ROME: Metabolic Equal', blurb: 'Metabolic disorders move pH and HCO3 in the SAME direction: both up (alkalosis) or both down (acidosis).' },
      { name: 'COPD token', blurb: 'CO2 retainers: chronic respiratory acidosis. Kidneys compensate by holding HCO3. O2 target stays 88–92%.' },
      { name: 'Vomiting token', blurb: 'Loses stomach acid → metabolic alkalosis. Lungs compensate by slowing breathing to retain CO2.' },
      { name: 'Diarrhea token', blurb: 'Loses base-rich fluid → metabolic acidosis. Lungs answer with deep rapid Kussmaul breathing.' },
      { name: 'Anxiety token', blurb: 'Hyperventilation blows off CO2 → respiratory alkalosis: tingling, carpopedal spasm. Slow the breathing.' }
    ],
    notes: '<h3>Acid-base — study notes (F2)</h3><ul><li>Step 1: pH acid or alkaline? Step 2: culprit — lungs (CO2) or metabolic (HCO3)? Step 3: compensation?</li><li>COPD retains CO2 → respiratory acidosis. Vomiting → metabolic alkalosis. Diarrhea/DKA → metabolic acidosis.</li><li>Kussmaul breathing compensates metabolic acidosis.</li><li>ROME arrows on the model: lungs point <strong>opposite</strong> ways, kidneys point the <strong>same</strong> way.</li><li>Vomit = up (alkalosis), diarrhea = down (acidosis) — out the top vs out the bottom.</li></ul>',
    build(H) {
      const cols = [0xe74c3c, 0xe67e22, 0xf4d03f, 0x58d68d, 0x5dade2, 0x2e86c1, 0x1a5276];
      cols.forEach((c, i) => H.box(0.8, 0.6, 0.6, c, -2.4 + i * 0.8, 1.6, 0, 'pH scale'));
      H.cone(0.25, 0.5, 0x2c3e50, 0.6, 2.4, 0, 'pH scale', Math.PI);
      H.sphere(0.55, 0xf1948a, -2.5, -0.3, 0.3, 'CO2 · lungs', 0.8, 1.1, 0.8);
      H.sphere(0.55, 0xf1948a, -1.6, -0.3, 0.3, 'CO2 · lungs', 0.8, 1.1, 0.8);
      H.cyl(0.14, 0.14, 0.9, 0xd98880, -2.05, 0.55, 0.3, 'CO2 · lungs');
      H.sphere(0.6, 0xa93226, 2.1, -0.3, 0.2, 'HCO3 · kidneys', 0.85, 1.1, 0.8);
      H.cyl(0.12, 0.12, 1.0, 0xcd6152, 2.1, 0.5, 0.2, 'HCO3 · kidneys');
      const plank = H.box(4.6, 0.18, 0.7, 0x7d6608, 0, -1.5, 0, 'Seesaw');
      plank.rotation.z = 0.12;
      H.cone(0.35, 0.7, 0x5d6d7e, 0, -2.0, 0, 'Seesaw', 0);
      H.box(0.75, 0.12, 0.8, 0x2ecc71, 0.56, 1.12, 0, 'Normal pH band');
      H.cone(0.16, 0.45, 0x58d68d, -0.85, -0.5, 0.9, 'ROME: Respiratory Opposite', 0);
      H.cone(0.16, 0.45, 0xe74c3c, -0.35, -0.5, 0.9, 'ROME: Respiratory Opposite', Math.PI);
      H.cone(0.16, 0.45, 0x58d68d, 0.35, -0.5, 0.9, 'ROME: Metabolic Equal', 0);
      H.cone(0.16, 0.45, 0x2e86c1, 0.85, -0.5, 0.9, 'ROME: Metabolic Equal', 0);
      H.box(0.4, 0.4, 0.4, 0x5d6d7e, -2.4, -1.15, 1.1, 'COPD token');
      H.box(0.4, 0.4, 0.4, 0xf4d03f, -0.8, -1.15, 1.1, 'Vomiting token');
      H.box(0.4, 0.4, 0.4, 0x935116, 0.8, -1.15, 1.1, 'Diarrhea token');
      H.box(0.4, 0.4, 0.4, 0xf1948a, 2.4, -1.15, 1.1, 'Anxiety token');
    } });

  // ---------------- Penicillin ----------------
  def({ id: 'penicillin', name: 'Penicillin Molecule', tags: 'chemistry drug betalactam antibiotic F8',
    parts: [
      { name: 'Beta-lactam ring', blurb: '4-membered warhead binding penicillin-binding proteins (PBPs) — blocks bacterial cell-wall crosslinking. Beta-lactamase enzymes destroy it.' },
      { name: 'Thiazolidine ring', blurb: '5-membered sulfur ring fused to the warhead; stabilizes the core nucleus (6-APA).' },
      { name: 'Side chain R', blurb: 'Variable arm deciding spectrum and resistance: ampicillin, oxacillin, amoxicillin differ here.' },
      { name: 'Carboxyl group', blurb: 'Acidic tail ionized at body pH — key to the drug binding its target and to allergy hapten formation.' },
      { name: 'Beta-lactamase target', blurb: 'The warhead amide bond bacterial enzymes snap open — that single cut kills the drug. Clavulanate sacrifices itself to shield it.' },
      { name: 'PBP binding pocket', blurb: 'Bacterial transpeptidase pocket the ring slots into — binding freezes cell-wall crosslinking and the bacterium bursts.' }
    ],
    notes: '<h3>Penicillin — study notes (F8)</h3><ul><li>-cillins kill bacteria by blocking <strong>cell-wall synthesis</strong> (PBPs).</li><li>Top board question: <strong>allergy history</strong> — anaphylaxis kills. Cross-allergy with cephalosporins ~10%.</li><li>Colors follow CPK: carbon dark, oxygen red, nitrogen blue, sulfur yellow, hydrogen white.</li><li><strong>Clavulanate + amoxicillin (co-amoxiclav):</strong> the sidekick jams bacterial lactamase so the warhead survives.</li><li>Allergy pearl: penicillin acts as a <strong>hapten</strong> — tiny drug + body protein = big immune reaction.</li></ul>',
    build(H) {
      const C = 0x2c3e50, O = 0xe74c3c, N = 0x2e86c1, S = 0xf4d03f, Hc = 0xecf0f1;
      const stick = (a, b) => H.tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], 0.07, 0x95a5a6, null);
      // Beta-lactam square (left)
      const b1 = [-1.6, 0.4, 0], b2 = [-0.7, 0.4, 0], b3 = [-0.7, -0.5, 0], b4 = [-1.6, -0.5, 0];
      H.sphere(0.22, C, b1[0], b1[1], b1[2], 'Beta-lactam ring');
      H.sphere(0.22, C, b2[0], b2[1], b2[2], 'Beta-lactam ring');
      H.sphere(0.22, N, b3[0], b3[1], b3[2], 'Beta-lactam ring');
      H.sphere(0.22, C, b4[0], b4[1], b4[2], 'Beta-lactam ring');
      stick(b1, b2); stick(b2, b3); stick(b3, b4); stick(b4, b1);
      H.sphere(0.2, O, -1.6, 1.15, 0, 'Beta-lactam ring');
      stick([-1.6, 0.62, 0], [-1.6, 1.0, 0]);
      // Thiazolidine pentagon (right, fused at b2/b3)
      const t1 = [0.1, 0.75, 0], t2 = [0.9, 0.3, 0], t3 = [0.7, -0.6, 0];
      H.sphere(0.22, C, t1[0], t1[1], t1[2], 'Thiazolidine ring');
      H.sphere(0.24, S, t2[0], t2[1], t2[2], 'Thiazolidine ring');
      H.sphere(0.22, C, t3[0], t3[1], t3[2], 'Thiazolidine ring');
      stick(b2, t1); stick(t1, t2); stick(t2, t3); stick(t3, b3);
      H.sphere(0.15, Hc, 1.45, 0.65, 0, 'Thiazolidine ring');
      stick([1.05, 0.45, 0], [1.35, 0.6, 0]);
      // Side chain arm (top-left)
      H.sphere(0.2, C, -2.3, 1.0, 0, 'Side chain R');
      H.sphere(0.2, N, -2.9, 0.4, 0, 'Side chain R');
      H.sphere(0.2, C, -2.5, -0.3, 0, 'Side chain R');
      H.sphere(0.18, O, -3.1, -0.85, 0, 'Side chain R');
      stick([-1.8, 0.55, 0], [-2.2, 0.9, 0]);
      stick([-2.3, 1.0, 0], [-2.9, 0.4, 0]);
      stick([-2.9, 0.4, 0], [-2.5, -0.3, 0]);
      stick([-2.5, -0.3, 0], [-3.1, -0.85, 0]);
      H.sphere(0.22, C, 0.7, -1.15, 0, 'Carboxyl group');
      H.sphere(0.2, O, 1.15, -1.45, 0, 'Carboxyl group');
      H.sphere(0.2, O, 0.25, -1.45, 0, 'Carboxyl group');
      stick([0.7, -0.6, 0], [0.7, -1.0, 0]);
      stick([0.7, -1.15, 0], [1.15, -1.45, 0]);
      stick([0.7, -1.15, 0], [0.25, -1.45, 0]);
      H.sphere(0.18, C, 1.35, 0.75, 0, 'Thiazolidine ring');
      H.sphere(0.18, C, 1.5, 0.1, 0, 'Thiazolidine ring');
      stick([1.05, 0.45, 0], [1.35, 0.75, 0]);
      stick([1.05, 0.3, 0], [1.5, 0.1, 0]);
      H.cone(0.13, 0.42, 0xe74c3c, -0.7, 0.62, 0, 'Beta-lactamase target', Math.PI);
      H.torus(0.72, 0.09, 0x7fb3d5, -1.15, -0.05, 0, 'PBP binding pocket');
    } });

  // ---------------- Model switching + public API ----------------
  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
  function setModel(id) {
    const d = DEFS.find((x) => x.id === id);
    if (!d) return;
    currentId = id;
    $('vizTitle').textContent = d.name;
    $('vizNotes').innerHTML = d.notes;
    partInfo = {};
    d.parts.forEach((p) => { partInfo[p.name] = p.blurb; });
    selectPartSilent();
    if (!inited) { renderSideFallback(); if (hasThree()) init(); else scheduleRetry(); return; }
    if (modelGroup) { scene.remove(modelGroup); disposeGroup(modelGroup); }
    modelGroup = new three.Group();
    scene.add(modelGroup);
    pickMeshes = [];
    const reg = [];
    d.build(helpers(modelGroup, reg));
    pickMeshes = reg;
    // Anchors = centroid of each part's meshes
    partAnchors = {};
    const acc = {};
    pickMeshes.forEach((m) => {
      const n = m.userData.part;
      acc[n] = acc[n] || { x: 0, y: 0, z: 0, k: 0 };
      acc[n].x += m.position.x; acc[n].y += m.position.y; acc[n].z += m.position.z; acc[n].k += 1;
    });
    Object.keys(acc).forEach((n) => {
      const a = acc[n];
      partAnchors[n] = new three.Vector3(a.x / a.k, a.y / a.k + 0.35, a.z / a.k);
    });
    orbit = { theta: 0.7, phi: 1.05, dist: 10 };
    $('vizFallback').hidden = true;
  }
  function selectPartSilent() {
    selected = null;
    $('vizInfo').innerHTML = '<h3>Part notes</h3><p class="muted">Click any labeled part in the viewport.</p>';
  }
  let retryCount = 0;
  function scheduleRetry() {
    if (retryCount >= 20 || hasThree()) { if (hasThree() && !inited) init(); return; }
    retryCount += 1;
    setTimeout(scheduleRetry, 500);
  }
  function enter() {
    if (!inited) {
      if (hasThree()) init();
      else { renderSideFallback(); scheduleRetry(); return; }
    }
    resize();
    setModel(currentId);
  }
  window.NLR_VIZ = {
    models: () => DEFS.map((d) => ({ id: d.id, name: d.name, tags: d.tags })),
    current: () => currentId,
    setModel,
    enter,
    preload: () => { if (hasThree() && !inited) { /* init on first enter to size correctly */ } },
    showLabels: (b) => { labelsOn = !!b; },
    spin: (b) => { spinning = !!b && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  };
  try { window.dispatchEvent(new window.Event('viz-ready')); } catch (e) { /* noop */ }
}
)();



