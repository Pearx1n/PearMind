use flate2::write::ZlibEncoder;
use flate2::Compression;
use std::env;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut pos: Vec<&str> = Vec::new();
    let mut tauri_flag_dir: Option<&str> = None;
    let mut idx = 1usize;
    while idx < args.len() {
        if args[idx] == "--tauri-icons" && idx + 1 < args.len() {
            tauri_flag_dir = Some(args[idx + 1].as_str());
            idx += 2;
            continue;
        }
        pos.push(args[idx].as_str());
        idx += 1;
    }
    let ico_path = pos.first().copied().unwrap_or("build/PearMind.ico");
    let png_path = pos.get(1).copied().unwrap_or("src/www/icon.png");
    let hd_dir = pos.get(2).copied().filter(|s| !s.is_empty());
    let tauri_dir = tauri_flag_dir.or_else(|| pos.get(3).copied().filter(|s| !s.is_empty()));

    if let Some(p) = Path::new(ico_path).parent() {
        let _ = fs::create_dir_all(p);
    }
    if let Some(p) = Path::new(png_path).parent() {
        let _ = fs::create_dir_all(p);
    }

    let sizes = [16u32, 32, 48, 64, 128, 256];
    let mut frames: Vec<Vec<u8>> = Vec::with_capacity(sizes.len());
    let mut rgba_256: Option<Vec<u8>> = None;
    for &size in &sizes {
        let rgba = render_icon_rgba(size, 4, false);
        frames.push(encode_png(size, size, &rgba));
        if size == 256 {
            rgba_256 = Some(rgba);
        }
    }

    write_ico(ico_path, &sizes, &frames);
    if ico_path.ends_with("PearMind.ico") {
        if let Some(ref raw256) = rgba_256 {
            let logo_rgba_path = Path::new(ico_path).with_file_name("installer-logo-256.rgba");
            fs::write(&logo_rgba_path, raw256).expect("write installer-logo-256.rgba");
        }
    }

    // High-clarity 512x512 in-app logo
    let rgba_512 = render_icon_rgba(512, 4, false);
    let png_512 = encode_png(512, 512, &rgba_512);
    fs::write(png_path, &png_512).expect("write icon.png");

    let mut png_1024_cache: Option<Vec<u8>> = None;
    if let Some(hd) = hd_dir {
        let hd_path = Path::new(hd);
        fs::create_dir_all(hd_path).expect("create hd icon dir");

        let rgba_2048 = render_icon_rgba(2048, 2, false);
        fs::write(hd_path.join("PearMind-Logo-2048x2048.png"), encode_png(2048, 2048, &rgba_2048))
            .expect("write 2048 png");

        let rgba_1024 = render_icon_rgba(1024, 3, false);
        let png_1024 = encode_png(1024, 1024, &rgba_1024);
        fs::write(hd_path.join("PearMind-Logo-1024x1024.png"), &png_1024)
            .expect("write 1024 png");
        png_1024_cache = Some(png_1024);

        fs::write(hd_path.join("PearMind-Logo-512x512.png"), &png_512)
            .expect("write 512 png");

        let rgba_char = render_icon_rgba(2048, 2, true);
        fs::write(
            hd_path.join("PearMind-Character-Transparent-2048x2048.png"),
            encode_png(2048, 2048, &rgba_char),
        )
        .expect("write transparent character 2048 png");

        fs::write(
            hd_path.join("PearMind-Logo-Vector-Editable.svg"),
            generate_editable_svg().as_bytes(),
        )
        .expect("write editable vector svg");
        println!("Generated PearMind HD icon study pack in {}", hd_path.display());
    }

    if let Some(td) = tauri_dir {
        let t_path = Path::new(td);
        fs::create_dir_all(t_path).expect("create tauri icons dir");
        let png_32 = &frames[1];
        let png_64 = &frames[3];
        let png_128 = &frames[4];
        let png_256 = &frames[5];
        let png_1024 = png_1024_cache.unwrap_or_else(|| {
            let rgba_1024 = render_icon_rgba(1024, 3, false);
            encode_png(1024, 1024, &rgba_1024)
        });

        fs::write(t_path.join("32x32.png"), png_32).expect("write 32x32.png");
        fs::write(t_path.join("128x128.png"), png_128).expect("write 128x128.png");
        fs::write(t_path.join("128x128@2x.png"), png_256).expect("write 128x128@2x.png");
        fs::write(t_path.join("icon.png"), &png_512).expect("write icon.png");
        write_ico(&t_path.join("icon.ico").to_string_lossy(), &sizes, &frames);
        write_icns(
            &t_path.join("icon.icns").to_string_lossy(),
            &[
                (*b"ic11", png_32),
                (*b"ic12", png_64),
                (*b"ic07", png_128),
                (*b"ic08", png_256),
                (*b"ic13", png_256),
                (*b"ic09", &png_512),
                (*b"ic14", &png_512),
                (*b"ic10", &png_1024),
            ],
        );
        println!("Generated Tauri multi-platform icons in {}", t_path.display());
    }

    println!("Generated Rust tilted-pear icon: {} and {}", ico_path, png_path);
}

#[derive(Clone, Copy)]
struct Rgba {
    r: f32,
    g: f32,
    b: f32,
    a: f32,
}

impl Rgba {
    fn from_u8(r: u8, g: u8, b: u8, a: u8) -> Self {
        Self {
            r: r as f32 / 255.0,
            g: g as f32 / 255.0,
            b: b as f32 / 255.0,
            a: a as f32 / 255.0,
        }
    }

    fn over(self, dst: Rgba) -> Rgba {
        let out_a = self.a + dst.a * (1.0 - self.a);
        if out_a <= 1e-6 {
            return Rgba { r: 0.0, g: 0.0, b: 0.0, a: 0.0 };
        }
        Rgba {
            r: (self.r * self.a + dst.r * dst.a * (1.0 - self.a)) / out_a,
            g: (self.g * self.a + dst.g * dst.a * (1.0 - self.a)) / out_a,
            b: (self.b * self.a + dst.b * dst.a * (1.0 - self.a)) / out_a,
            a: out_a,
        }
    }
}

fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t.clamp(0.0, 1.0)
}

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn sd_rounded_box(px: f32, py: f32, bx: f32, by: f32, r: f32) -> f32 {
    let qx = px.abs() - bx + r;
    let qy = py.abs() - by + r;
    let out_dist = (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt();
    let in_dist = qx.max(qy).min(0.0);
    out_dist + in_dist - r
}

fn dist_to_segment(px: f32, py: f32, a: (f32, f32), b: (f32, f32)) -> f32 {
    let vx = b.0 - a.0;
    let vy = b.1 - a.1;
    let wx = px - a.0;
    let wy = py - a.1;
    let len_sq = vx * vx + vy * vy;
    let t = if len_sq > 1e-8 { ((wx * vx + wy * vy) / len_sq).clamp(0.0, 1.0) } else { 0.0 };
    let cx = a.0 + t * vx - px;
    let cy = a.1 + t * vy - py;
    (cx * cx + cy * cy).sqrt()
}

fn pear_body_sdf(lx: f32, ly: f32) -> f32 {
    let d1 = (lx * lx + (ly + 0.135) * (ly + 0.135)).sqrt() - 0.112;
    let d2 = (lx * lx + (ly - 0.075) * (ly - 0.075)).sqrt() - 0.198;
    let k = 0.096;
    let h = (0.5 + 0.5 * (d2 - d1) / k).clamp(0.0, 1.0);
    lerp(d2, d1, h) - k * h * (1.0 - h)
}

fn rot2(x: f32, y: f32, cx: f32, cy: f32, angle: f32) -> (f32, f32) {
    let dx = x - cx;
    let dy = y - cy;
    let c = angle.cos();
    let s = angle.sin();
    (dx * c + dy * s, -dx * s + dy * c)
}

fn sample_pixel(u: f32, v: f32, px_scale: f32, pear_only: bool) -> Rgba {
    let mut col = Rgba { r: 0.0, g: 0.0, b: 0.0, a: 0.0 };
    let pear_zoom = if pear_only { 1.34_f32 } else { 1.24_f32 };
    let eff_scale = px_scale * pear_zoom;
    let aa = 1.05 / px_scale;
    let pear_aa = 1.05 / eff_scale;

    if !pear_only {
        // Standard full-frame 96% Win11 squircle with minimal clean porcelain card
        let half = 0.48;
        let radius = 0.22;
        let d_shadow = sd_rounded_box(u - 0.5, v - 0.512, 0.476, 0.476, radius);
        let shadow_cov = 1.0 - smoothstep(-aa, aa * 2.5, d_shadow);
        if shadow_cov > 0.0 {
            col = Rgba { r: 0.06, g: 0.14, b: 0.10, a: 0.09 * shadow_cov }.over(col);
        }

        let d_bg = sd_rounded_box(u - 0.5, v - 0.5, half, half, radius);
        let bg_cov = 1.0 - smoothstep(-aa, aa, d_bg);
        if bg_cov > 0.0 {
            let gt = ((u - 0.02) * 0.40 + (v - 0.02) * 0.60).clamp(0.0, 1.0);
            let mut bg = Rgba {
                r: lerp(253.0, 243.0, gt) / 255.0,
                g: lerp(254.0, 247.0, gt) / 255.0,
                b: lerp(252.0, 244.0, gt) / 255.0,
                a: bg_cov,
            };
            // Subtle crisp hairline rim border (simplified: no heavy color rim or glowing blocks)
            let rim_w = (1.5 / px_scale).max(0.0025);
            let rim = 1.0 - smoothstep(rim_w * 0.4, rim_w * 1.4, d_bg.abs());
            if rim > 0.0 {
                bg = Rgba { r: 214.0 / 255.0, g: 226.0 / 255.0, b: 218.0 / 255.0, a: 0.85 * rim * bg_cov }.over(bg);
            }
            col = bg.over(col);
        }
    }

    // Transform into enlarged tilted cartoon pear coordinates (~14.9 deg tilt)
    let pu = (u - 0.50) / pear_zoom + 0.49;
    let pv = (v - 0.538) / pear_zoom + 0.56;
    let (lx, ly) = rot2(pu, pv, 0.49, 0.56, 0.26);

    // Stem (behind top of pear)
    let stem_d = dist_to_segment(lx, ly, (0.0, -0.23), (-0.015, -0.30))
        .min(dist_to_segment(lx, ly, (-0.015, -0.30), (-0.042, -0.345)));
    let stem_w = 0.019_f32.max(0.65 / eff_scale);
    let outline_w = 0.0155_f32.max(0.65 / eff_scale);

    let stem_out_cov = 1.0 - smoothstep(stem_w + outline_w * 0.85 - pear_aa, stem_w + outline_w * 0.85 + pear_aa, stem_d);
    if stem_out_cov > 0.0 {
        let inner_c = Rgba::from_u8(120, 53, 15, 255);
        let stem_in_cov = 1.0 - smoothstep(stem_w - pear_aa, stem_w + pear_aa, stem_d);
        let mixed = Rgba {
            r: lerp(20.0 / 255.0, inner_c.r, stem_in_cov),
            g: lerp(83.0 / 255.0, inner_c.g, stem_in_cov),
            b: lerp(45.0 / 255.0, inner_c.b, stem_in_cov),
            a: stem_out_cov,
        };
        col = mixed.over(col);
    }

    // Fresh emerald leaf next to stem
    let (fx, fy) = rot2(lx, ly, 0.095, -0.295, -0.46);
    let leaf_r = ((fx / 0.082).powi(2) + (fy / 0.038).powi(2)).sqrt();
    let leaf_dist = (leaf_r - 1.0) * 0.048;
    let leaf_out_cov = 1.0 - smoothstep(outline_w * 0.85 - pear_aa, outline_w * 0.85 + pear_aa, leaf_dist);
    if leaf_out_cov > 0.0 {
        let leaf_in_cov = 1.0 - smoothstep(-pear_aa, pear_aa, leaf_dist);
        let lt = ((fx + 0.08) / 0.16).clamp(0.0, 1.0);
        let mut lc = Rgba {
            r: lerp(74.0, 22.0, lt) / 255.0,
            g: lerp(222.0, 163.0, lt) / 255.0,
            b: lerp(128.0, 74.0, lt) / 255.0,
            a: leaf_out_cov,
        };
        let dark_rim = Rgba::from_u8(20, 83, 45, 255);
        lc.r = lerp(dark_rim.r, lc.r, leaf_in_cov);
        lc.g = lerp(dark_rim.g, lc.g, leaf_in_cov);
        lc.b = lerp(dark_rim.b, lc.b, leaf_in_cov);
        if fx.abs() < 0.056 && leaf_in_cov > 0.1 {
            let vein_cov = 1.0 - smoothstep(0.004 - pear_aa, 0.004 + pear_aa, fy.abs());
            lc = Rgba { r: 220.0 / 255.0, g: 252.0 / 255.0, b: 231.0 / 255.0, a: 0.65 * vein_cov * leaf_out_cov }.over(lc);
        }
        col = lc.over(col);
    }

    // Main pear body (simplified 2-stop pear lime-gold fill + crisp outline, no messy cheek/belly patches)
    let d_pear = pear_body_sdf(lx, ly);
    let pear_out_cov = 1.0 - smoothstep(outline_w - pear_aa, outline_w + pear_aa, d_pear);
    if pear_out_cov > 0.0 {
        let pear_in_cov = 1.0 - smoothstep(-pear_aa, pear_aa, d_pear);
        let grad_diag = ((lx + 0.16) * 0.55 + (ly + 0.22) * 0.92) / 0.62;
        let t = grad_diag.clamp(0.0, 1.0);
        let mut pcol = Rgba {
            r: lerp(246.0, 134.0, t) / 255.0,
            g: lerp(240.0, 214.0, t) / 255.0,
            b: lerp(132.0, 74.0, t) / 255.0,
            a: 1.0,
        };

        // Crisp glossy highlight pill on upper-left cheek
        let (hx, hy) = rot2(lx, ly, -0.078, -0.105, -0.35);
        let hd = ((hx / 0.024).powi(2) + (hy / 0.054).powi(2)).sqrt();
        let hl_cov = 1.0 - smoothstep(0.75, 1.05, hd);
        if hl_cov > 0.0 {
            pcol = Rgba { r: 1.0, g: 1.0, b: 1.0, a: 0.65 * hl_cov }.over(pcol);
        }

        // Minimal cute cartoon eyes + smile (no pink cheek spots for cleaner aesthetic)
        if eff_scale >= 22.0 {
            let eye_r = 0.026;
            for ex in [-0.066_f32, 0.066_f32] {
                let ed = ((lx - ex).powi(2) + (ly - 0.052).powi(2)).sqrt();
                let eye_cov = 1.0 - smoothstep(eye_r - pear_aa, eye_r + pear_aa, ed);
                if eye_cov > 0.0 {
                    pcol = Rgba { r: 20.0 / 255.0, g: 83.0 / 255.0, b: 45.0 / 255.0, a: eye_cov }.over(pcol);
                    let cd = ((lx - (ex - 0.008)).powi(2) + (ly - 0.044).powi(2)).sqrt();
                    let catch_cov = 1.0 - smoothstep(0.008 - pear_aa * 0.5, 0.008 + pear_aa * 0.5, cd);
                    if catch_cov > 0.0 {
                        pcol = Rgba { r: 1.0, g: 1.0, b: 1.0, a: catch_cov }.over(pcol);
                    }
                }
            }

            if ly > 0.064 {
                let sm_c = (lx * lx + (ly - 0.054).powi(2)).sqrt();
                let sm_d = (sm_c - 0.032).abs();
                let sm_mask = if lx.abs() < 0.033 { 1.0 } else { 0.0 };
                let sm_cov = (1.0 - smoothstep(0.0095 - pear_aa, 0.0095 + pear_aa, sm_d)) * sm_mask;
                if sm_cov > 0.0 {
                    pcol = Rgba { r: 20.0 / 255.0, g: 83.0 / 255.0, b: 45.0 / 255.0, a: sm_cov }.over(pcol);
                }
            }
        }

        let out_c = Rgba::from_u8(20, 83, 45, 255);
        let final_pear = Rgba {
            r: lerp(out_c.r, pcol.r, pear_in_cov),
            g: lerp(out_c.g, pcol.g, pear_in_cov),
            b: lerp(out_c.b, pcol.b, pear_in_cov),
            a: pear_out_cov,
        };
        col = final_pear.over(col);
    }

    col
}

fn render_icon_rgba(size: u32, ss: u32, pear_only: bool) -> Vec<u8> {
    let mut out = vec![0u8; (size * size * 4) as usize];
    for y in 0..size {
        for x in 0..size {
            let mut ar = 0.0f32;
            let mut ag = 0.0f32;
            let mut ab = 0.0f32;
            let mut aa = 0.0f32;
            for sy in 0..ss {
                for sx in 0..ss {
                    let u = (x as f32 + (sx as f32 + 0.5) / ss as f32) / size as f32;
                    let v = (y as f32 + (sy as f32 + 0.5) / ss as f32) / size as f32;
                    let c = sample_pixel(u, v, size as f32, pear_only);
                    ar += c.r * c.a;
                    ag += c.g * c.a;
                    ab += c.b * c.a;
                    aa += c.a;
                }
            }
            let n = (ss * ss) as f32;
            let avg_a = (aa / n).clamp(0.0, 1.0);
            let idx = ((y * size + x) * 4) as usize;
            if avg_a > 1e-5 {
                out[idx] = ((ar / aa) * 255.0).round().clamp(0.0, 255.0) as u8;
                out[idx + 1] = ((ag / aa) * 255.0).round().clamp(0.0, 255.0) as u8;
                out[idx + 2] = ((ab / aa) * 255.0).round().clamp(0.0, 255.0) as u8;
                out[idx + 3] = (avg_a * 255.0).round().clamp(0.0, 255.0) as u8;
            }
        }
    }
    out
}

fn generate_editable_svg() -> String {
    r##"<?xml version="1.0" encoding="UTF-8"?>
<!--
  PearMind Logo — Enlarged & Simplified Vector Source (1024x1024)
  96% full-frame squircle matching standard Windows 11 desktop icon proportions,
  with clean porcelain backdrop and enlarged tilted pear mark.
-->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bgCardGrad" x1="20" y1="20" x2="1004" y2="1004" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FDFEFC"/>
      <stop offset="100%" stop-color="#F3F7F4"/>
    </linearGradient>
    <linearGradient id="pearBodyGrad" x1="-160" y1="-220" x2="180" y2="260" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F6F084"/>
      <stop offset="100%" stop-color="#86D64A"/>
    </linearGradient>
    <linearGradient id="leafGrad" x1="-82" y1="0" x2="82" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#4ADE80"/>
      <stop offset="100%" stop-color="#16A34A"/>
    </linearGradient>
    <filter id="cardShadow" x="-8%" y="-8%" width="116%" height="120%">
      <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#10241A" flood-opacity="0.09"/>
    </filter>
  </defs>

  <!-- Layer 1: Full-Frame Clean Porcelain Squircle (96% size) -->
  <g id="layer-bg-squircle" filter="url(#cardShadow)">
    <rect x="20.5" y="20.5" width="983" height="983" rx="225" fill="url(#bgCardGrad)" stroke="#D6E2DA" stroke-width="4"/>
  </g>

  <!-- Layer 2: Enlarged Tilted Cartoon Pear Character (1.24x scale, +14.9 deg tilt) -->
  <g id="layer-tilted-pear" transform="translate(501.8 552.0) scale(1.24) rotate(14.9)">
    <g id="layer-stem" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M 0 -235 L -15 -307 L -43 -353" stroke="#14532D" stroke-width="64"/>
      <path d="M 0 -235 L -15 -307 L -43 -353" stroke="#78350F" stroke-width="38"/>
    </g>
    <g id="layer-leaf" transform="translate(97.3 -302.1) rotate(-26.4)">
      <ellipse cx="0" cy="0" rx="84" ry="39" fill="url(#leafGrad)" stroke="#14532D" stroke-width="28" paint-order="stroke fill"/>
      <line x1="-54" y1="0" x2="54" y2="0" stroke="#DCFCE7" stroke-opacity="0.68" stroke-width="8" stroke-linecap="round"/>
    </g>
    <g id="layer-pear-body">
      <path d="M 0 -253 C 74 -253, 118 -204, 128 -135 C 136 -82, 203 -20, 203 77 C 203 192, 115 280, 0 280 C -115 280, -203 192, -203 77 C -203 -20, -136 -82, -128 -135 C -118 -204, -74 -253, 0 -253 Z" fill="url(#pearBodyGrad)" stroke="#14532D" stroke-width="32" stroke-linejoin="round" paint-order="stroke fill"/>
    </g>
    <g id="layer-gloss-highlight" transform="translate(-79.9 -107.5) rotate(-20.1)">
      <ellipse cx="0" cy="0" rx="24.5" ry="55.3" fill="#FFFFFF" fill-opacity="0.65"/>
    </g>
    <g id="layer-face">
      <circle id="eye-left" cx="-67.6" cy="53.2" r="26.6" fill="#14532D"/>
      <circle id="eye-left-catchlight" cx="-75.8" cy="45.1" r="8.2" fill="#FFFFFF"/>
      <circle id="eye-right" cx="67.6" cy="53.2" r="26.6" fill="#14532D"/>
      <circle id="eye-right-catchlight" cx="59.4" cy="45.1" r="8.2" fill="#FFFFFF"/>
      <path id="smile" d="M -31.1 65.5 A 32.8 32.8 0 0 0 31.1 65.5" fill="none" stroke="#14532D" stroke-width="19.5" stroke-linecap="round"/>
    </g>
  </g>
</svg>
"##.to_string()
}

fn crc32(data: &[u8]) -> u32 {
    let mut crc = 0xFFFF_FFFFu32;
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            let mask = (crc & 1).wrapping_neg();
            crc = (crc >> 1) ^ (0xEDB8_8320u32 & mask);
        }
    }
    !crc
}

fn write_chunk(out: &mut Vec<u8>, chunk_type: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    out.extend_from_slice(chunk_type);
    out.extend_from_slice(data);
    let mut crc_buf = Vec::with_capacity(4 + data.len());
    crc_buf.extend_from_slice(chunk_type);
    crc_buf.extend_from_slice(data);
    out.extend_from_slice(&crc32(&crc_buf).to_be_bytes());
}

fn encode_png(w: u32, h: u32, rgba: &[u8]) -> Vec<u8> {
    let mut png = Vec::new();
    png.extend_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);

    let mut ihdr = Vec::with_capacity(13);
    ihdr.extend_from_slice(&w.to_be_bytes());
    ihdr.extend_from_slice(&h.to_be_bytes());
    ihdr.push(8);
    ihdr.push(6);
    ihdr.push(0);
    ihdr.push(0);
    ihdr.push(0);
    write_chunk(&mut png, b"IHDR", &ihdr);

    let stride = (w * 4) as usize;
    let mut raw = Vec::with_capacity((stride + 1) * h as usize);
    for y in 0..h as usize {
        raw.push(0);
        raw.extend_from_slice(&rgba[y * stride..(y + 1) * stride]);
    }
    let mut enc = ZlibEncoder::new(Vec::new(), Compression::best());
    enc.write_all(&raw).unwrap();
    let compressed = enc.finish().unwrap();
    write_chunk(&mut png, b"IDAT", &compressed);
    write_chunk(&mut png, b"IEND", &[]);
    png
}

fn write_ico(path: &str, sizes: &[u32], frames: &[Vec<u8>]) {
    let mut f = File::create(path).expect("create ico");
    f.write_all(&0u16.to_le_bytes()).unwrap();
    f.write_all(&1u16.to_le_bytes()).unwrap();
    f.write_all(&(sizes.len() as u16).to_le_bytes()).unwrap();

    let mut offset = 6u32 + 16u32 * (sizes.len() as u32);
    for (i, &s) in sizes.iter().enumerate() {
        let w_byte = if s >= 256 { 0u8 } else { s as u8 };
        let len = frames[i].len() as u32;
        f.write_all(&[w_byte, w_byte, 0, 0]).unwrap();
        f.write_all(&1u16.to_le_bytes()).unwrap();
        f.write_all(&32u16.to_le_bytes()).unwrap();
        f.write_all(&len.to_le_bytes()).unwrap();
        f.write_all(&offset.to_le_bytes()).unwrap();
        offset += len;
    }
    for frame in frames {
        f.write_all(frame).unwrap();
    }
}

fn write_icns(path: &str, entries: &[([u8; 4], &[u8])]) {
    let mut total_len: u32 = 8;
    for (_, data) in entries {
        total_len += 8 + (data.len() as u32);
    }
    let mut f = File::create(path).expect("create icns");
    f.write_all(b"icns").unwrap();
    f.write_all(&total_len.to_be_bytes()).unwrap();
    for (tag, data) in entries {
        let block_len = 8 + (data.len() as u32);
        f.write_all(tag).unwrap();
        f.write_all(&block_len.to_be_bytes()).unwrap();
        f.write_all(data).unwrap();
    }
}
