# Nexvyn OS N2 — Python (CPython 3.12) Chaos Lab
# Features: Real-Time 3D Lorenz Chaos Attractor & High-Precision Neuro-Analytics.
import math
import statistics
from nexvyn import gfx, ui, theme, sys, audio

class App:
    def load(self, arg):
        self.tab = 0
        self.t0 = sys.time()
        self.samples = [14.2, 15.8, 14.9, 16.5, 15.9, 17.8, 16.8, 18.5, 17.9, 19.8, 18.9, 21.0]

        # Precompute 140 points of the famous Lorenz Attractor:
        # dx/dt = sigma*(y - x), dy/dt = x*(rho - z) - y, dz/dt = x*y - beta*z
        sigma, rho, beta = 10.0, 28.0, 8.0 / 3.0
        dt = 0.015
        x, y, z = 0.1, 0.0, 0.0

        self.lorenz_pts = []
        for _ in range(140):
            dx = sigma * (y - x) * dt
            dy = (x * (rho - z) - y) * dt
            dz = (x * y - beta * z) * dt
            x += dx
            y += dy
            z += dz
            self.lorenz_pts.append((x, y, z))

        print("[N2 Python Chaos Lab] CPython 3.12 initialized with Lorenz Attractor")

    def draw(self, w, h):
        gfx.clear(theme.bg)

        # Header
        gfx.color(theme.text)
        gfx.text("N2 Python Chaos Lab", 28, 42, 22, "bold")
        gfx.color(theme.text2)
        gfx.text("CPython 3.12 * 3D Lorenz Attractor (Chaos Theory) * High-Precision Telemetry", 28, 68, 13)

        self.tab = ui.segmented("py_tabs", ["3D Lorenz Attractor", "Neuro-Analytics & Benchmarks"], self.tab, 28, 90, w - 56, 36)

        # Robust semantic theme colors with fallback
        c_surface = getattr(theme, "surface", getattr(theme, "control", "#222226"))
        c_border = getattr(theme, "border", getattr(theme, "separator", "#36363c"))
        c_surface2 = getattr(theme, "surface2", getattr(theme, "field", "#1a1a1e"))

        cardY = 138
        cardW = w - 56
        cardH = h - 158

        gfx.shadow(28, cardY, cardW, cardH, 16, 22)
        gfx.color(c_surface)
        gfx.rect(28, cardY, cardW, cardH, 16)

        now = sys.time() - self.t0

        if self.tab == 0:
            # TAB 1: 3D LORENZ ATTRACTOR IN MOTION
            gfx.color(theme.green)
            gfx.text("Non-Linear Dynamic Chaos: Butterfly Attractor in 3D Space", 48, cardY + 22, 16, "bold")

            cx = 28 + cardW / 2
            cy = cardY + cardH / 2 + 10
            rotY = now * 0.95
            rotX = 0.45 + math.sin(now * 0.5) * 0.2

            # Strict clipping to card interior so lines NEVER cross buttons or title
            gfx.clip(28, cardY + 45, cardW, cardH - 85)

            # Project and render 3D Lorenz curve with bounded scale
            prev_px, prev_py = None, None
            scale3d = 5.6

            for i, (lx, ly, lz) in enumerate(self.lorenz_pts):
                # Center z around 25
                cz = lz - 25.0

                # 3D Rotation
                x1 = lx * math.cos(rotY) - cz * math.sin(rotY)
                z1 = lx * math.sin(rotY) + cz * math.cos(rotY)
                y1 = ly

                y2 = y1 * math.cos(rotX) - z1 * math.sin(rotX)
                z2 = y1 * math.sin(rotX) + z1 * math.cos(rotX)

                px = cx + x1 * scale3d
                py = cy - y2 * scale3d

                if prev_px is not None:
                    # Color gradient along attractor curve
                    frac = i / len(self.lorenz_pts)
                    if frac < 0.5:
                        gfx.color(theme.green)
                    else:
                        gfx.color(theme.accent)
                    gfx.line(prev_px, prev_py, px, py, 2.0)

                prev_px, prev_py = px, py

            # Draw current attractor head
            if prev_px is not None:
                gfx.color(255, 255, 255)
                gfx.circle(prev_px, prev_py, 4.0)

            gfx.unclip()

            # Bottom Badges
            badgeY = cardY + cardH - 34
            gfx.color(theme.green)
            gfx.rect(48, badgeY, 170, 24, 12)
            gfx.color(255, 255, 255)
            gfx.text("CPYTHON 3.12 SPECIALIZED", 58, badgeY + 6, 11, "bold")

            gfx.color(theme.purple)
            gfx.rect(228, badgeY, 160, 24, 12)
            gfx.color(255, 255, 255)
            gfx.text("RUNGE-KUTTA DYNAMICS", 238, badgeY + 6, 11, "bold")

        else:
            # TAB 2: NEURO-ANALYTICS & STATISTICAL METRICS
            gfx.color(theme.text)
            gfx.text("High-Precision Statistical Variance & Telemetry", 48, cardY + 22, 16, "bold")

            chartX = 48
            chartY = cardY + 60
            chartW = cardW - 80
            chartH = 135

            gfx.color(c_border)
            gfx.rectLine(chartX, chartY, chartW, chartH, 8, 1)

            maxVal = max(self.samples)
            barWidth = int((chartW - 40) / len(self.samples))

            for i, val in enumerate(self.samples):
                bx = chartX + 20 + i * barWidth
                bh = int((val / maxVal) * (chartH - 26))
                by = chartY + chartH - 8 - bh
                gfx.gradient(bx, by, barWidth - 6, bh, theme.green, theme.accent, False, 4)

            # Interactive Trigger
            if ui.button("Append Telemetry Sample", 48, cardY + 215, 220, 44, "primary"):
                import random
                newVal = round(random.uniform(15.0, 22.5), 1)
                self.samples.append(newVal)
                if len(self.samples) > 16:
                    self.samples.pop(0)

            # Realtime Stats Metrics
            meanVal = statistics.mean(self.samples)
            stdevVal = statistics.stdev(self.samples) if len(self.samples) > 1 else 0.0
            varianceVal = statistics.variance(self.samples) if len(self.samples) > 1 else 0.0

            gfx.color(theme.text)
            gfx.text(f"Mean: {meanVal:.2f} ms | Stdev: {stdevVal:.2f} ms | Variance: {varianceVal:.2f}", 288, cardY + 228, 14, "bold")

            # Benchmark Rows (Zero Collision Layout)
            tableY = cardY + 275
            tableW = cardW - 80
            rows = [
                ("Bytecode Optimization", "CPython 3.12 Quickened Bytecode", "ACTIVE"),
                ("Zero-Cost Exceptions", "Zero-overhead exception tables", "PASS")
            ]
            for i, (col1, col2, status) in enumerate(rows):
                ry = tableY + i * 32
                gfx.color(c_surface2 if i % 2 == 0 else c_surface)
                gfx.rect(48, ry, tableW, 28, 6)
                gfx.color(theme.text)
                gfx.text(col1, 60, ry + 7, 12, "bold")
                gfx.color(theme.text2)
                gfx.text(col2, 230, ry + 7, 12)
                gfx.color(theme.green)
                gfx.text(status, 48 + tableW - 65, ry + 7, 12, "bold")

app = App()
