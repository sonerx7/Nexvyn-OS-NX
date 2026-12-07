// Nexvyn OS N2 — JavaScript (QuickJS-ng ES2023)
// Features: Real-Time 3D Wireframe Torus (Donut) Projection & Multi-Body Orbital Nebula.
let t0 = 0;
let activeTab = 0;
let torusVertices = [];
let particles = [];
let counter = 0;

export default {
  load(arg) {
    t0 = sys.time();

    // 1. Generate 3D Torus Vertices (16 rings x 10 tube segments = 160 vertices)
    const R = 72; // Major radius
    const r = 28; // Minor radius
    torusVertices = [];
    for (let i = 0; i < 16; i++) {
      const u = (i * Math.PI * 2) / 16;
      for (let j = 0; j < 10; j++) {
        const v = (j * Math.PI * 2) / 10;
        const x = (R + r * Math.cos(v)) * Math.cos(u);
        const y = (R + r * Math.cos(v)) * Math.sin(u);
        const z = r * Math.sin(v);
        torusVertices.push({ x, y, z, ring: i, seg: j });
      }
    }

    // 2. Generate 48 Orbital Nebula Particles
    particles = Array.from({ length: 48 }, (_, i) => ({
      angle: (i * Math.PI * 2) / 48,
      dist: 55 + (i % 5) * 22,
      speed: 0.9 + (i % 4) * 0.35,
      size: 3 + (i % 3) * 2.2,
      core: i % 2 === 0 ? 1 : 2
    }));

    console.log("[N2 JS Hyper-Torus] Initialized QuickJS-ng ES2023 Engine");
  },

  draw(w, h) {
    gfx.clear(theme.bg);

    // Header
    gfx.color(theme.text);
    gfx.text("N2 JavaScript Hyper-Torus", 28, 42, 22, "bold");
    gfx.color(theme.text2);
    gfx.text("QuickJS-ng ES2023 * Real-Time 3D Torus Projection * Orbital Nebula Physics", 28, 68, 13);

    // Segmented Tabs
    activeTab = ui.segmented("js_tabs", ["3D Wireframe Torus", "Orbital Nebula & State"], activeTab, 28, 90, w - 56, 36);

    const cardY = 138;
    const cardW = w - 56;
    const cardH = h - 158;

    gfx.shadow(28, cardY, cardW, cardH, 16, 22);
    gfx.color(theme.surface);
    gfx.rect(28, cardY, cardW, cardH, 16);

    const now = sys.time() - t0;

    if (activeTab === 0) {
      // TAB 1: 3D WIREFRAME TORUS PROJECTION
      gfx.color(theme.orange);
      gfx.text("Real-Time 3-Axis 3D Torus Mesh Projection (160 Vertices)", 48, cardY + 22, 16, "bold");

      const cx = 28 + cardW / 2;
      const cy = cardY + cardH / 2 + 10;
      const yaw = now * 1.2;
      const pitch = now * 0.85;
      const roll = now * 0.45;

      const fov = 260;
      const camDist = 200;

      // Project vertices to 2D screen space
      const projected = [];
      for (let i = 0; i < torusVertices.length; i++) {
        const v = torusVertices[i];

        // 3D Rotation Matrix
        // 1. Yaw (Y-axis)
        let x1 = v.x * Math.cos(yaw) - v.z * Math.sin(yaw);
        let z1 = v.x * Math.sin(yaw) + v.z * Math.cos(yaw);
        let y1 = v.y;

        // 2. Pitch (X-axis)
        let y2 = y1 * Math.cos(pitch) - z1 * Math.sin(pitch);
        let z2 = y1 * Math.sin(pitch) + z1 * Math.cos(pitch);
        let x2 = x1;

        // 3. Roll (Z-axis)
        let x3 = x2 * Math.cos(roll) - y2 * Math.sin(roll);
        let y3 = x2 * Math.sin(roll) + y2 * Math.cos(roll);
        let z3 = z2 + camDist;

        // Perspective Division
        const scale = fov / z3;
        const px = cx + x3 * scale;
        const py = cy + y3 * scale;

        projected.push({ px, py, z: z3, ring: v.ring, seg: v.seg });
      }

      // Render Torus Wireframe Connections
      for (let i = 0; i < projected.length; i++) {
        const p1 = projected[i];

        // Connect along tube segment
        const nextSeg = p1.seg === 9 ? i - 9 : i + 1;
        const p2 = projected[nextSeg];

        // Connect along ring
        const nextRing = (i + 10) % projected.length;
        const p3 = projected[nextRing];

        // Depth cueing
        const alpha = Math.min(255, Math.max(70, Math.floor((1.0 - (p1.z - 120) / 160) * 255)));
        gfx.color(255, 149, 0, alpha);
        gfx.line(p1.px, p1.py, p2.px, p2.py, 1.2);
        gfx.line(p1.px, p1.py, p3.px, p3.py, 1.0);
      }

      // Render Vertex Points with Depth Glow
      for (const p of projected) {
        if (p.z < camDist) {
          gfx.color(255, 255, 255);
          gfx.circle(p.px, p.py, 2.5);
        }
      }

      // Status Badges
      const badgeY = cardY + cardH - 34;
      gfx.color(theme.orange);
      gfx.rect(48, badgeY, 150, 24, 12);
      gfx.color(255, 255, 255);
      gfx.text("QUICKJS-NG ES2023", 58, badgeY + 6, 11, "bold");

      gfx.color(theme.purple);
      gfx.rect(208, badgeY, 160, 24, 12);
      gfx.color(255, 255, 255);
      gfx.text("3D PROJECTION MATRIX", 218, badgeY + 6, 11, "bold");

    } else {
      // TAB 2: ORBITAL NEBULA & REACTIVE STATE
      gfx.color(theme.text);
      gfx.text("Multi-Body Orbital Nebula & Reactive State Engine", 48, cardY + 22, 16, "bold");

      const cx1 = 48 + cardW * 0.32;
      const cy1 = cardY + cardH * 0.48;
      const cx2 = 48 + cardW * 0.68;
      const cy2 = cardY + cardH * 0.48;

      // Draw Dual Gravity Vortices
      gfx.gradient(cx1 - 50, cy1 - 50, 100, 100, theme.orange, theme.purple, false, 50);
      gfx.gradient(cx2 - 50, cy2 - 50, 100, 100, theme.blue, theme.green, false, 50);

      // Render 48 Orbiting Bodies with Trails
      for (const p of particles) {
        const curAngle = p.angle + now * p.speed;
        const center = p.core === 1 ? { x: cx1, y: cy1 } : { x: cx2, y: cy2 };
        const px = center.x + Math.cos(curAngle) * p.dist;
        const py = center.y + Math.sin(curAngle) * (p.dist * 0.7);

        gfx.color(255, 255, 255, 230);
        gfx.circle(px, py, p.size);
      }

      // Interactive Controls (Zero-Overflow Responsive Layout)
      const bY = cardY + cardH - 52;
      if (ui.button("Inject Energy (+1)", 48, bY, 160, 38, "primary")) {
        counter++;
        audio.tone(480 + counter * 25, 0.1, 0.6, "triangle");
      }

      if (ui.button("Stabilize Orbit", 218, bY, 130, 38)) {
        counter = 0;
      }

      gfx.color(theme.text);
      gfx.text("System Energy: " + counter + " MeV | Bodies: 48", 366, bY + 11, 13, "bold");
    }
  }
};
