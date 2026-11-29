from pathlib import Path


WEAPONS = {
    "mx15": {
        "name": "MX15",
        "role": "COMPACT DEFENSE",
        "accent": "#55d9e7",
        "body": "#263943",
        "barrel": 50,
        "stock": 34,
        "magazine": "short",
        "optic": "micro",
    },
    "xr16": {
        "name": "XR-16",
        "role": "ASSAULT RIFLE",
        "accent": "#9bdf93",
        "body": "#334238",
        "barrel": 74,
        "stock": 44,
        "magazine": "curved",
        "optic": "scope",
    },
    "viper": {
        "name": "VIPER-9",
        "role": "SUBMACHINE GUN",
        "accent": "#f0b467",
        "body": "#40352c",
        "barrel": 39,
        "stock": 24,
        "magazine": "straight",
        "optic": "micro",
    },
    "breaker": {
        "name": "BREAKER-12",
        "role": "TACTICAL SHOTGUN",
        "accent": "#e98773",
        "body": "#453632",
        "barrel": 80,
        "stock": 31,
        "magazine": "shell",
        "optic": "none",
    },
    "sentinel": {
        "name": "SENTINEL",
        "role": "PRECISION RIFLE",
        "accent": "#9bbcff",
        "body": "#303a4d",
        "barrel": 101,
        "stock": 53,
        "magazine": "short",
        "optic": "long",
    },
    "mammoth": {
        "name": "MAMUTE",
        "role": "LIGHT MACHINE GUN",
        "accent": "#e8d071",
        "body": "#414330",
        "barrel": 84,
        "stock": 48,
        "magazine": "drum",
        "optic": "rail",
    },
    "v12": {
        "name": "V12",
        "role": "EVOLVING SHOTGUN",
        "accent": "#ffcc58",
        "body": "#493934",
        "barrel": 68,
        "stock": 37,
        "magazine": "tube",
        "optic": "rail",
    },
    "kai9": {
        "name": "KAI-9 RUSH",
        "role": "TACTICAL RUSH SMG",
        "accent": "#55d9e7",
        "body": "#26373e",
        "barrel": 48,
        "stock": 29,
        "magazine": "straight",
        "optic": "micro",
    },
}


def magazine_shape(kind: str) -> str:
    shapes = {
        "short": '<path d="M111 67h20l-3 19h-15z"/>',
        "curved": '<path d="M109 65h21l4 14-9 12-15-3 4-10z"/>',
        "straight": '<path d="M112 65h17v24h-16z"/>',
        "shell": '<path d="M115 65h15v19h-15z"/><circle cx="120" cy="73" r="2" fill="#e98773"/><circle cx="126" cy="73" r="2" fill="#e98773"/>',
        "drum": '<path d="M109 65h25v12a12 12 0 0 1-25 0z"/>',
        "tube": '<rect x="108" y="67" width="25" height="8" rx="4"/><path d="M112 75v8"/>',
    }
    return shapes[kind]


def optic_shape(kind: str, accent: str) -> str:
    shapes = {
        "none": "",
        "micro": f'<path d="M104 37h26v8h-26z"/><rect x="111" y="31" width="13" height="8" rx="2" fill="{accent}"/>',
        "scope": f'<path d="M96 35h43v9H96z"/><path d="M104 31h27v4h-27z" fill="{accent}"/>',
        "long": f'<path d="M80 31h60v10H80z"/><path d="M91 27h39v4H91z" fill="{accent}"/><path d="M85 41v6m50-6v6"/>',
        "rail": f'<path d="M90 37h47v5H90z"/><path d="M108 30h18v7h-18z" fill="{accent}"/>',
    }
    return shapes[kind]


def render_weapon(key: str, weapon: dict[str, object]) -> str:
    accent = str(weapon["accent"])
    body = str(weapon["body"])
    barrel_end = 145 + int(weapon["barrel"])
    stock_start = 70 - int(weapon["stock"])
    magazine = magazine_shape(str(weapon["magazine"]))
    optic = optic_shape(str(weapon["optic"]), accent)
    if key in {"breaker", "v12"}:
        barrels = (
            f'<path d="M145 48h{barrel_end - 145}v7H145z"/>'
            f'<path d="M145 59h{barrel_end - 145}v7H145z"/>'
        )
    else:
        barrels = f'<path d="M145 54h{barrel_end - 145}v10H145z"/>'

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 116" role="img" aria-labelledby="title desc">
  <title id="title">{weapon["name"]} weapon art</title>
  <desc id="desc">{weapon["role"]} equipment illustration for Operation Neon.</desc>
  <defs>
    <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#213541" stop-opacity=".94"/>
      <stop offset="1" stop-color="#101b28" stop-opacity=".62"/>
    </linearGradient>
    <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
      <stop stop-color="#aab9ba"/>
      <stop offset=".42" stop-color="#556972"/>
      <stop offset="1" stop-color="#26343d"/>
    </linearGradient>
    <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse">
      <path d="M12 0H0V12" fill="none" stroke="#d7f0f3" stroke-opacity=".055"/>
    </pattern>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <rect x="1" y="1" width="258" height="114" rx="8" fill="url(#panel)" stroke="{accent}" stroke-opacity=".38"/>
  <rect x="1" y="1" width="258" height="114" rx="8" fill="url(#grid)"/>
  <path d="M16 91h228" stroke="{accent}" stroke-opacity=".2"/>
  <text x="17" y="20" fill="{accent}" font-family="Arial,sans-serif" font-size="7" font-weight="700" letter-spacing="1.7">{weapon["role"]}</text>
  <text x="242" y="20" text-anchor="end" fill="#eaf3f3" fill-opacity=".72" font-family="Arial,sans-serif" font-size="7" letter-spacing="1">{key.upper()}</text>
  <g stroke="#111a20" stroke-width="2" stroke-linejoin="round">
    <path d="M{stock_start} 51l20-8 26 5v21l-25 5-21-9z" fill="{body}"/>
    <path d="M64 50l18-6 15 8v17H64z" fill="url(#steel)"/>
    <path d="M79 50l19-9 52 3 12 12-8 13-65 1-10-7z" fill="{body}"/>
    {barrels}
    <path d="M{barrel_end} 51h8v17h-8z" fill="#15232b"/>
    <path d="M93 65l19 2-4 23-13 2-8-16z" fill="{body}"/>
    <path d="M99 83l13 1-2 5-12-1z" fill="{accent}" stroke="none"/>
    {magazine}
    <path d="M72 48h76v3H72z" fill="{accent}" stroke="none" opacity=".8"/>
    <path d="M49 55h18v3H49zM69 74h22v3H69z" fill="url(#steel)"/>
    {optic}
  </g>
  <g fill="none" stroke="{accent}" stroke-width="1.4" opacity=".9" filter="url(#glow)">
    <path d="M30 98h20m-10-10v20M225 98h20m-10-10v20"/>
  </g>
  <text x="17" y="108" fill="#e6f0f0" font-family="Arial,sans-serif" font-size="9" font-weight="700" letter-spacing="1.3">{weapon["name"]}</text>
  <text x="243" y="108" text-anchor="end" fill="#a8bac0" font-family="Arial,sans-serif" font-size="6" letter-spacing="1">OP // ARMORY</text>
</svg>'''


def main() -> None:
    output = Path(__file__).resolve().parent / "assets" / "weapons"
    output.mkdir(parents=True, exist_ok=True)
    for key, weapon in WEAPONS.items():
        (output / f"{key}.svg").write_text(render_weapon(key, weapon), encoding="utf-8")
    print(f"Generated {len(WEAPONS)} weapon illustrations in {output}")


if __name__ == "__main__":
    main()
