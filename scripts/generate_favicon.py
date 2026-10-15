# scripts/generate_favicon.py
# Generates brand-compliant, transparent favicon assets for Zhisu (知序)
# Assets produced:
# 1. favicon.svg (Clean vector, brand blue #3B5BDB, no masks, no black shapes)
# 2. favicon-32x32.png, favicon-48x48.png, favicon-16x16.png
# 3. favicon.ico (Multi-size icon with 16x16, 32x32, 48x48)

import os
import shutil
from PIL import Image, ImageDraw

SVG_CONTENT = '''<svg width="64" height="64" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <!-- Zhisu (知序) Brand Favicon: Two staggered pages with transparent negative space and top-right dog-ear fold -->
  <!-- Back Sheet (Top-Left) -->
  <path
    d="M 15 22
       A 10 10 0 0 1 25 12
       H 53
       A 10 10 0 0 1 63 22
       V 26
       H 38
       A 3 3 0 0 0 35 29
       V 66
       A 10 10 0 0 1 25 76
       H 25
       A 10 10 0 0 1 15 66
       Z"
    fill="#3B5BDB"
  />

  <!-- Front Sheet (Offset Down-Right) -->
  <path
    d="M 40 32
       H 68
       L 84 48
       V 84
       A 8 8 0 0 1 76 92
       H 48
       A 8 8 0 0 1 40 84
       Z"
    fill="#3B5BDB"
  />

  <!-- Dog-Ear Fold Flap on Top-Right -->
  <path
    d="M 68 32
       V 44
       A 4 4 0 0 0 72 48
       H 84
       Z"
    fill="#748FFC"
  />
</svg>
'''

def render_high_res_icon(size=512):
    # Scale from 100x100 to size x size
    scale = size / 100.0
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Colors
    BRAND_BLUE = (59, 91, 219, 255)       # #3B5BDB
    FOLD_ACCENT = (116, 143, 252, 255)    # #748FFC

    def pt(x, y):
        return (round(x * scale), round(y * scale))

    # 1. Back Sheet
    # To draw smooth vector curves in PIL, we can draw the back sheet polygon with arcs or rounded rects
    # Outer rectangle: (15, 12) to (63, 76), rx=10
    # Transparent gap cutout: from (35, 26) to (100, 100)
    # Let's draw Back Sheet as rounded rectangle on high-res mask
    back_sheet = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    b_draw = ImageDraw.Draw(back_sheet)
    b_draw.rounded_rectangle(
        [round(15 * scale), round(12 * scale), round(63 * scale), round(76 * scale)],
        radius=round(10 * scale),
        fill=BRAND_BLUE
    )

    # Cut out the negative space gap (from 35, 26 to bottom right with radius 3 at inner corner)
    # We clear the area so it's transparent
    gap_mask = Image.new("L", (size, size), 255)
    g_draw = ImageDraw.Draw(gap_mask)
    # Cutout rectangle
    g_draw.rounded_rectangle(
        [round(35 * scale), round(26 * scale), size, size],
        radius=round(3 * scale),
        fill=0
    )
    # Apply gap mask to back sheet alpha
    r, g, b, a = back_sheet.split()
    a = Image.composite(a, Image.new("L", (size, size), 0), gap_mask)
    back_sheet.putalpha(a)

    # Composite back sheet onto main canvas
    img.alpha_composite(back_sheet)

    # 2. Front Sheet
    # Polygon: (40, 32) -> (68, 32) -> (84, 48) -> (84, 84) -> curve to (76, 92) -> (48, 92) -> curve to (40, 84) -> (40, 32)
    front_sheet = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    f_draw = ImageDraw.Draw(front_sheet)

    # Base rounded rect from (40, 32) to (84, 92) with radius 8
    f_draw.rounded_rectangle(
        [round(40 * scale), round(32 * scale), round(84 * scale), round(92 * scale)],
        radius=round(8 * scale),
        fill=BRAND_BLUE
    )

    # Cut off top-right triangle where dog-ear fold is: triangle (68, 32) to (84, 32) to (84, 48)
    notch_mask = Image.new("L", (size, size), 255)
    n_draw = ImageDraw.Draw(notch_mask)
    n_draw.polygon(
        [pt(68, 32), pt(86, 32), pt(86, 50), pt(84, 48), pt(68, 32)],
        fill=0
    )
    fr, fg, fb, fa = front_sheet.split()
    fa = Image.composite(fa, Image.new("L", (size, size), 0), notch_mask)
    front_sheet.putalpha(fa)

    # 3. Dog-Ear Fold Flap
    # Triangle / polygon: (68, 32) -> (68, 44) -> curve to (72, 48) -> (84, 48) -> (68, 32)
    f_draw = ImageDraw.Draw(front_sheet)
    fold_poly = [
        pt(68, 32),
        pt(68, 44),
        pt(70, 47),
        pt(73, 48),
        pt(84, 48),
    ]
    f_draw.polygon(fold_poly, fill=FOLD_ACCENT)

    # Composite front sheet onto main canvas
    img.alpha_composite(front_sheet)

    return img

def main():
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    web_public = os.path.join(base_dir, "web", "public")
    server_public = os.path.join(base_dir, "server", "public")

    os.makedirs(web_public, exist_ok=True)
    os.makedirs(server_public, exist_ok=True)

    print("1. Generating favicon.svg...")
    svg_path_web = os.path.join(web_public, "favicon.svg")
    svg_path_server = os.path.join(server_public, "favicon.svg")
    with open(svg_path_web, "w", encoding="utf-8") as f:
        f.write(SVG_CONTENT.strip() + "\n")
    with open(svg_path_server, "w", encoding="utf-8") as f:
        f.write(SVG_CONTENT.strip() + "\n")
    print(f"   Saved {svg_path_web}")

    print("2. Rendering high-res master icon (512x512)...")
    master = render_high_res_icon(512)

    sizes = [16, 32, 48, 64]
    rendered_icons = {}
    for sz in sizes:
        resample_mode = getattr(Image, "Resampling", Image).LANCZOS
        icon = master.resize((sz, sz), resample=resample_mode)
        rendered_icons[sz] = icon
        png_name = f"favicon-{sz}x{sz}.png"
        icon.save(os.path.join(web_public, png_name), "PNG")
        icon.save(os.path.join(server_public, png_name), "PNG")
        print(f"   Generated {png_name} (RGBA, transparent background)")

    print("3. Generating multi-resolution favicon.ico...")
    ico_path_web = os.path.join(web_public, "favicon.ico")
    ico_path_server = os.path.join(server_public, "favicon.ico")
    rendered_icons[32].save(
        ico_path_web,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)]
    )
    rendered_icons[32].save(
        ico_path_server,
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)]
    )
    print(f"   Saved {ico_path_web} and {ico_path_server}")

    # Validation checks
    print("4. Validating generated pixels...")
    test_img = rendered_icons[32]
    # Check top-left corner is transparent
    tl_pixel = test_img.getpixel((0, 0))
    assert tl_pixel[3] == 0, f"Corner pixel should be transparent, got {tl_pixel}"
    
    # Check center pixels are predominantly brand blue (#3B5BDB)
    # #3B5BDB is R=59, G=91, B=219
    blue_pixels = 0
    black_pixels = 0
    for y in range(32):
        for x in range(32):
            px = test_img.getpixel((x, y))
            r, g, b, a = px
            if a > 50:
                if b > 140 and r < 100:
                    blue_pixels += 1
                if r < 10 and g < 10 and b < 10:
                    black_pixels += 1

    assert black_pixels == 0, f"Found {black_pixels} black pixels! Forbidden!"
    assert blue_pixels > 200, f"Expected >200 blue pixels in 32x32 icon, found {blue_pixels}"
    print(f"   Validation passed! 0 black pixels, {blue_pixels} vibrant brand blue pixels, corners transparent.")

if __name__ == "__main__":
    main()
